#import <React/RCTBridgeModule.h>
#import <React/RCTInvalidating.h>
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <stdio.h>
#import <sys/stat.h>
#import <unistd.h>

static const off_t MaxBytes = 256 * 1024 * 1024;

static NSString *DocumentRoot(void) {
  NSString *dir = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
  return [dir stringByAppendingPathComponent:@"studio"];
}

static dispatch_queue_t DocumentQueue(void) {
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ queue = dispatch_queue_create("cc.evuo.inkform.documents", DISPATCH_QUEUE_SERIAL); });
  return queue;
}

static BOOL ValidFile(NSString *path) {
  struct stat info;
  return path && lstat(path.fileSystemRepresentation, &info) == 0 &&
      S_ISREG(info.st_mode) && info.st_size <= MaxBytes;
}

static void RemoveExport(NSString *name) {
  if (!name) return;
  NSString *path = [DocumentRoot() stringByAppendingPathComponent:name];
  if (path) unlink(path.fileSystemRepresentation);
}

static BOOL CopyProject(NSURL *url, NSProgress *progress) {
  NSString *root = DocumentRoot();
  if (!url.isFileURL || !ValidFile(url.path) ||
      ![NSFileManager.defaultManager createDirectoryAtPath:root withIntermediateDirectories:YES
                                               attributes:nil error:NULL]) return NO;
  NSString *temporary = [root stringByAppendingPathComponent:NSUUID.UUID.UUIDString];
  NSString *incoming = [root stringByAppendingPathComponent:@"incoming.inkform"];
  FILE *input = fopen(url.fileSystemRepresentation, "rb");
  if (!input) return NO;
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
      complete = feof(input) && !ferror(input);
      break;
    }
    total += count;
    if (total > MaxBytes || fwrite(buffer, 1, count, output) != count) break;
  }
  fclose(input);
  if (fclose(output) == 0 && complete && !progress.cancelled &&
      rename(temporary.fileSystemRepresentation, incoming.fileSystemRepresentation) == 0) return YES;
  [NSFileManager.defaultManager removeItemAtPath:temporary error:NULL];
  return NO;
}

static BOOL ReadDocument(NSURL *url, NSProgress *progress) {
  if (!url.isFileURL || progress.cancelled) return NO;
  BOOL scoped = [url startAccessingSecurityScopedResource];
  NSFileCoordinator *coordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
  progress.cancellationHandler = ^{ [coordinator cancel]; };
  __block BOOL copied = NO;
  NSError *error = nil;
  [coordinator coordinateReadingItemAtURL:url options:0 error:&error byAccessor:^(NSURL *local) {
    copied = CopyProject(local, progress);
  }];
  progress.cancellationHandler = nil;
  if (scoped) [url stopAccessingSecurityScopedResource];
  return !error && copied;
}

@interface InkDocuments : NSObject <RCTBridgeModule, RCTInvalidating, UIDocumentPickerDelegate,
                                     UIAdaptivePresentationControllerDelegate>
@property(nonatomic, strong) UIDocumentPickerViewController *picker;
@property(nonatomic, strong) NSProgress *progress;
@property(nonatomic, copy) NSString *name;
@property(nonatomic, copy) RCTPromiseResolveBlock resolve;
@property(nonatomic, copy) RCTPromiseRejectBlock reject;
@property(nonatomic) BOOL invalidated;
@end

@implementation InkDocuments
RCT_EXPORT_MODULE(InkDocuments)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

- (void)finish:(BOOL)success error:(NSString *)message {
  if (!self.progress) return;
  self.picker.delegate = nil;
  self.picker.presentationController.delegate = nil;
  self.picker = nil;
  self.progress = nil;
  NSString *name = self.name;
  RCTPromiseResolveBlock resolve = self.resolve;
  RCTPromiseRejectBlock reject = self.reject;
  self.name = nil;
  self.resolve = nil;
  self.reject = nil;
  dispatch_async(DocumentQueue(), ^{
    RemoveExport(name);
    if (message) reject(@"INK_DOCUMENT", message, nil);
    else resolve(@(success));
  });
}

- (void)present:(NSURL *)source {
  UIViewController *host = RCTPresentedViewController();
  if (!host.view.window || host.isBeingDismissed || host.presentedViewController) {
    [self finish:NO error:@"Could not open the file picker."];
    return;
  }
  UIDocumentPickerViewController *picker = source
      ? [[UIDocumentPickerViewController alloc] initForExportingURLs:@[source] asCopy:YES]
      : [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeData] asCopy:NO];
  self.picker = picker;
  picker.delegate = self;
  picker.presentationController.delegate = self;
  [host presentViewController:picker animated:YES completion:nil];
  if (!picker.presentingViewController) [self finish:NO error:@"Could not open the file picker."];
}

- (void)begin:(NSString *)name resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  if (self.invalidated || self.progress) {
    BOOL discard = name && ![name isEqualToString:self.name];
    dispatch_async(DocumentQueue(), ^{
      if (discard) RemoveExport(name);
      reject(@"INK_DOCUMENT", @"The file picker is unavailable.", nil);
    });
    return;
  }
  NSProgress *progress = [NSProgress discreteProgressWithTotalUnitCount:1];
  self.progress = progress;
  self.resolve = resolve;
  self.reject = reject;
  self.name = name;
  if (!name) {
    [self present:nil];
    return;
  }
  dispatch_async(DocumentQueue(), ^{
    NSString *path = [DocumentRoot() stringByAppendingPathComponent:name];
    NSURL *source = ValidFile(path) ? [NSURL fileURLWithPath:path isDirectory:NO] : nil;
    dispatch_async(dispatch_get_main_queue(), ^{
      if (progress != self.progress) return;
      if (source) [self present:source];
      else [self finish:NO error:@"Choose a project up to 256 MiB."];
    });
  });
}

RCT_EXPORT_METHOD(save:(NSString *)name resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  if (!name.length || ![[NSPredicate predicateWithFormat:@"SELF MATCHES %@", @"Inkform-[0-9]+[.]inkform"]
                          evaluateWithObject:name]) {
    reject(@"INK_DOCUMENT", @"Invalid project name.", nil);
    return;
  }
  [self begin:name resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(open:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self begin:nil resolve:resolve reject:reject];
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
  if (controller != self.picker) return;
  NSURL *url = urls.firstObject;
  if (self.name || !url) {
    [self finish:url != nil error:nil];
    return;
  }
  controller.delegate = nil;
  controller.presentationController.delegate = nil;
  self.picker = nil;
  NSProgress *progress = self.progress;
  dispatch_async(DocumentQueue(), ^{
    BOOL copied = ReadDocument(url, progress);
    dispatch_async(dispatch_get_main_queue(), ^{
      if (progress != self.progress) return;
      [self finish:copied error:copied ? nil : @"Could not copy the project. Maximum size is 256 MiB."];
    });
  });
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
  if (controller == self.picker) [self finish:NO error:nil];
}

- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
  if (controller.presentedViewController == self.picker) [self finish:NO error:nil];
}

- (void)invalidate {
  dispatch_async(dispatch_get_main_queue(), ^{
    self.invalidated = YES;
    [self.progress cancel];
    [self.picker dismissViewControllerAnimated:NO completion:nil];
    [self finish:NO error:nil];
  });
}
@end
