#import <React/RCTBridgeModule.h>
#import <React/RCTInvalidating.h>
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <fcntl.h>
#import <stdio.h>
#import <string.h>
#import <sys/stat.h>
#import <unistd.h>

static const off_t SyncLimit = 256LL * 1024 * 1024;
static NSString *const FolderKey = @"InkformSyncFolderBookmark";

static dispatch_queue_t SyncQueue(void) {
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ queue = dispatch_queue_create("cc.evuo.inkform.sync", DISPATCH_QUEUE_SERIAL); });
  return queue;
}

static NSURL *StudioDirectory(void) {
  NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                       inDomains:NSUserDomainMask].firstObject;
  return [support URLByAppendingPathComponent:@"studio" isDirectory:YES];
}

static BOOL ValidRevision(NSString *name) {
  if (![name isKindOfClass:NSString.class] || name.length > 255) return NO;
  static NSPredicate *pattern;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    pattern = [NSPredicate predicateWithFormat:@"SELF MATCHES %@", @"Inkform-[0-9]+[.]inkform"];
  });
  return [pattern evaluateWithObject:name];
}

static BOOL Remember(NSURL *folder, NSProgress *progress) {
  NSData *bookmark = [folder bookmarkDataWithOptions:NSURLBookmarkCreationMinimalBookmark
                     includingResourceValuesForKeys:nil relativeToURL:nil error:NULL];
  if (!bookmark.length || progress.cancelled) return NO;
  [NSUserDefaults.standardUserDefaults setObject:bookmark forKey:FolderKey];
  return YES;
}

static id WithFolder(NSURL *selection, NSProgress *progress, id (^work)(NSURL *)) {
  BOOL stale = NO;
  NSURL *folder = selection;
  if (!folder) {
    NSData *bookmark = [NSUserDefaults.standardUserDefaults dataForKey:FolderKey];
    if (!bookmark.length) return nil;
    folder = [NSURL URLByResolvingBookmarkData:bookmark options:0
                                relativeToURL:nil bookmarkDataIsStale:&stale error:NULL];
  }
  if (progress.cancelled || !folder.isFileURL || ![folder startAccessingSecurityScopedResource]) return nil;
  @try {
    NSNumber *directory = nil, *writable = nil;
    if (![folder getResourceValue:&directory forKey:NSURLIsDirectoryKey error:NULL] ||
        !directory.boolValue || progress.cancelled) return nil;
    if ([folder getResourceValue:&writable forKey:NSURLIsWritableKey error:NULL] &&
        writable && !writable.boolValue) return nil;
    if ((selection || stale) && !Remember(folder, progress)) return nil;
    return work(folder);
  } @finally {
    [folder stopAccessingSecurityScopedResource];
  }
}

static id Coordinated(NSURL *target, BOOL writing, NSProgress *progress, id (^work)(NSURL *)) {
  NSFileCoordinator *coordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
  __block id result = nil;
  NSError *error = nil;
  progress.cancellationHandler = ^{ [coordinator cancel]; };
  void (^accessor)(NSURL *) = ^(NSURL *url) {
    if (!progress.cancelled && url.isFileURL) result = work(url);
  };
  if (writing) {
    [coordinator coordinateWritingItemAtURL:target options:0 error:&error byAccessor:accessor];
  } else {
    [coordinator coordinateReadingItemAtURL:target options:NSFileCoordinatorReadingWithoutChanges
                                      error:&error byAccessor:accessor];
  }
  progress.cancellationHandler = nil;
  return error || progress.cancelled ? nil : result;
}

static NSArray<NSString *> *Revisions(NSURL *folder, NSProgress *progress) {
  NSArray *keys = @[NSURLIsRegularFileKey, NSURLIsSymbolicLinkKey, NSURLFileSizeKey];
  NSArray<NSURL *> *children = [NSFileManager.defaultManager contentsOfDirectoryAtURL:folder
                             includingPropertiesForKeys:keys options:NSDirectoryEnumerationSkipsHiddenFiles error:NULL];
  if (!children) return nil;
  NSMutableArray<NSString *> *names = [NSMutableArray new];
  for (NSURL *child in children) {
    if (progress.cancelled) return nil;
    if (!ValidRevision(child.lastPathComponent)) continue;
    NSNumber *regular = nil, *link = nil, *size = nil;
    if (![child getResourceValue:&regular forKey:NSURLIsRegularFileKey error:NULL] || !regular.boolValue ||
        ![child getResourceValue:&link forKey:NSURLIsSymbolicLinkKey error:NULL] || link.boolValue) continue;
    if ([child getResourceValue:&size forKey:NSURLFileSizeKey error:NULL] && size.longLongValue > SyncLimit) continue;
    [names addObject:child.lastPathComponent];
  }
  return [names sortedArrayUsingComparator:^NSComparisonResult(NSString *a, NSString *b) {
    if (a.length != b.length) return a.length > b.length ? NSOrderedAscending : NSOrderedDescending;
    return [b compare:a];
  }];
}

static BOOL CopyRevision(NSURL *source, NSURL *target, BOOL exclusive, NSProgress *progress) {
  if (!source.isFileURL || !target.isFileURL || progress.cancelled) return NO;
  int fd = open(source.fileSystemRepresentation, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK);
  if (fd < 0) return NO;
  struct stat info;
  if (fstat(fd, &info) || !S_ISREG(info.st_mode) || info.st_size < 12 || info.st_size > SyncLimit) {
    close(fd);
    return NO;
  }
  FILE *input = fdopen(fd, "rb");
  if (!input) {
    close(fd);
    return NO;
  }
  NSString *name = [@".inkform-" stringByAppendingString:NSUUID.UUID.UUIDString];
  NSURL *temporary = [target.URLByDeletingLastPathComponent URLByAppendingPathComponent:name];
  FILE *output = fopen(temporary.fileSystemRepresentation, "wbx");
  if (!output) {
    fclose(input);
    return NO;
  }
  uint8_t buffer[64 * 1024];
  off_t total = 0;
  BOOL complete = NO;
  while (!progress.cancelled) {
    size_t count = fread(buffer, 1, sizeof(buffer), input);
    if (!count) {
      complete = feof(input) && !ferror(input) && total == info.st_size;
      break;
    }
    if (!total && (count < 8 || memcmp(buffer, "INKFORM1", 8))) break;
    total += count;
    if (total > SyncLimit || fwrite(buffer, 1, count, output) != count) break;
  }
  fclose(input);
  if (fclose(output) == 0 && complete && !progress.cancelled) {
    const char *from = temporary.fileSystemRepresentation;
    const char *to = target.fileSystemRepresentation;
    int status = exclusive ? renamex_np(from, to, RENAME_EXCL) : rename(from, to);
    if (!status) return YES;
  }
  unlink(temporary.fileSystemRepresentation);
  return NO;
}

@interface InkSync : NSObject <RCTBridgeModule, RCTInvalidating, UIDocumentPickerDelegate,
                               UIAdaptivePresentationControllerDelegate>
@property(nonatomic, strong) UIDocumentPickerViewController *picker;
@property(nonatomic, copy) RCTPromiseResolveBlock resolve;
@property(nonatomic, copy) RCTPromiseRejectBlock reject;
@property(nonatomic, strong) NSMutableSet<NSProgress *> *operations;
@property(nonatomic) BOOL invalidated;
@end

@implementation InkSync
RCT_EXPORT_MODULE(InkSync)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

- (void)perform:(id (^)(NSProgress *))work failure:(NSString *)message
        resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  if (self.invalidated) return;
  if (!self.operations) self.operations = [NSMutableSet new];
  NSProgress *progress = [NSProgress discreteProgressWithTotalUnitCount:1];
  [self.operations addObject:progress];
  dispatch_async(SyncQueue(), ^{
    @autoreleasepool {
      id result = work(progress);
      dispatch_async(dispatch_get_main_queue(), ^{
        [self.operations removeObject:progress];
        if (self.invalidated || progress.cancelled) return;
        if (result) resolve(result == NSNull.null ? nil : result);
        else reject(@"INK_SYNC", message, nil);
      });
    }
  });
}

- (void)finishPicker:(NSURL *)selection {
  if (!self.picker) return;
  self.picker.delegate = nil;
  self.picker.presentationController.delegate = nil;
  self.picker = nil;
  RCTPromiseResolveBlock resolve = self.resolve;
  RCTPromiseRejectBlock reject = self.reject;
  self.resolve = nil;
  self.reject = nil;
  if (self.invalidated) return;
  if (!selection) {
    resolve(@NO);
    return;
  }
  [self perform:^id(NSProgress *progress) {
    return WithFolder(selection, progress, ^id(NSURL *folder) { return @YES; });
  } failure:@"Could not save access to the selected folder." resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(choose:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  UIViewController *host = RCTPresentedViewController();
  if (self.invalidated || self.picker || !host.view.window || host.isBeingDismissed ||
      host.presentedViewController) {
    reject(@"INK_SYNC", @"Could not open the folder picker.", nil);
    return;
  }
  UIDocumentPickerViewController *picker =
      [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeFolder] asCopy:NO];
  self.resolve = resolve;
  self.reject = reject;
  self.picker = picker;
  picker.delegate = self;
  picker.presentationController.delegate = self;
  [host presentViewController:picker animated:YES completion:nil];
  if (!picker.presentingViewController) [self finishPicker:nil];
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
  if (controller == self.picker) [self finishPicker:urls.firstObject];
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
  if (controller == self.picker) [self finishPicker:nil];
}

- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
  if (controller.presentedViewController == self.picker) [self finishPicker:nil];
}

RCT_EXPORT_METHOD(linked:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self perform:^id(NSProgress *progress) {
    return WithFolder(nil, progress, ^id(NSURL *folder) { return @YES; }) ?: @NO;
  } failure:@"Could not check the linked folder." resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(disconnect:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self.picker dismissViewControllerAnimated:NO completion:nil];
  [self finishPicker:nil];
  [self perform:^id(NSProgress *progress) {
    if (!progress.cancelled) [NSUserDefaults.standardUserDefaults removeObjectForKey:FolderKey];
    return NSNull.null;
  } failure:@"Could not disconnect the folder." resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(list:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self perform:^id(NSProgress *progress) {
    return WithFolder(nil, progress, ^id(NSURL *folder) {
      return Coordinated(folder, NO, progress, ^id(NSURL *local) {
        return Revisions(local, progress);
      });
    });
  } failure:@"Could not read the linked folder. Check your connection and try again." resolve:resolve reject:reject];
}

- (void)transfer:(NSString *)name uploading:(BOOL)upload
         resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  if (!ValidRevision(name)) {
    reject(@"INK_SYNC", @"Invalid project name.", nil);
    return;
  }
  [self perform:^id(NSProgress *progress) {
    NSURL *root = StudioDirectory();
    NSURL *local = [root URLByAppendingPathComponent:upload ? name : @"incoming.inkform" isDirectory:NO];
    id result = WithFolder(nil, progress, ^id(NSURL *folder) {
      if (![NSFileManager.defaultManager createDirectoryAtURL:root withIntermediateDirectories:YES
                                                  attributes:nil error:NULL]) return nil;
      NSURL *revision = [folder URLByAppendingPathComponent:name isDirectory:NO];
      return Coordinated(revision, upload, progress, ^id(NSURL *remote) {
        if (![remote.lastPathComponent isEqualToString:name]) return nil;
        if (!upload) {
          NSString *actual = nil;
          if (![remote getResourceValue:&actual forKey:NSURLNameKey error:NULL] ||
              ![actual isEqualToString:name]) return nil;
        }
        BOOL copied = upload ? CopyRevision(local, remote, YES, progress)
                             : CopyRevision(remote, local, NO, progress);
        return copied ? NSNull.null : nil;
      });
    });
    if (upload && local) unlink(local.fileSystemRepresentation);
    return result;
  } failure:upload ? @"Could not save a new revision. Check folder access, available space and the 256 MiB limit."
                   : @"Could not restore this revision. Check the folder and the 256 MiB limit."
    resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(push:(NSString *)name resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self transfer:name uploading:YES resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(pull:(NSString *)name resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self transfer:name uploading:NO resolve:resolve reject:reject];
}

- (void)invalidate {
  dispatch_async(dispatch_get_main_queue(), ^{
    self.invalidated = YES;
    [self.picker dismissViewControllerAnimated:NO completion:nil];
    [self finishPicker:nil];
    for (NSProgress *progress in self.operations) [progress cancel];
    [self.operations removeAllObjects];
  });
}
@end
