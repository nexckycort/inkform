#import <React/RCTAssert.h>
#import <React/RCTBridgeModule.h>

extern bool ink_watch_crashes(const char *, const char *);
extern void ink_record_crash(const char *, const char *, const uintptr_t *, size_t);

static NSURL *DiagnosticFile(NSString *name) {
  NSRange valid = [name rangeOfString:@"^[A-Za-z0-9%_-][A-Za-z0-9%_.-]{0,199}$" options:NSRegularExpressionSearch];
  if (valid.location == NSNotFound) return nil;
  NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                        inDomains:NSUserDomainMask].firstObject;
  NSURL *directory = [support URLByAppendingPathComponent:@"diagnostics" isDirectory:YES];
  if (![NSFileManager.defaultManager createDirectoryAtURL:directory withIntermediateDirectories:YES
                                              attributes:nil error:nil]) return nil;
  // Pending reports belong to this installation, so they stay out of device backups.
  [directory setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
  return [directory URLByAppendingPathComponent:name isDirectory:NO];
}

static NSUncaughtExceptionHandler *nextExceptionHandler;

// Rust covers signals, including the abort that follows an exception. Describing it first keeps its cause.
static void SaveException(NSException *exception) {
  enum { limit = 48 };
  uintptr_t callers[limit];
  size_t count = 0;
  for (NSNumber *address in exception.callStackReturnAddresses) {
    if (count == limit) break;
    callers[count++] = address.unsignedIntegerValue;
  }
  // JavaScript reports its own fatal errors before React Native raises them again.
  BOOL reported = [exception.name hasPrefix:RCTFatalExceptionName];
  ink_record_crash(reported ? NULL : exception.name.UTF8String, (exception.reason ?: @"").UTF8String, callers, count);
  if (nextExceptionHandler) nextExceptionHandler(exception);
}

// Runs before main, so it also covers failures while the app starts.
__attribute__((constructor)) static void WatchCrashes(void) {
  @autoreleasepool {
    NSURL *file = DiagnosticFile(@"native-crash.txt");
    if (!file) return;
    NSDictionary *info = NSBundle.mainBundle.infoDictionary;
    NSString *build = [NSString stringWithFormat:@"%@ (%@)", info[@"CFBundleShortVersionString"], info[@"CFBundleVersion"]];
    if (!ink_watch_crashes(file.fileSystemRepresentation, build.UTF8String)) return;
    nextExceptionHandler = NSGetUncaughtExceptionHandler();
    NSSetUncaughtExceptionHandler(SaveException);
  }
}

// Synchronous on purpose: a fatal JavaScript error ends the process as soon as its handler returns.
@interface InkDiagnostics : NSObject <RCTBridgeModule>
@end
@implementation InkDiagnostics
RCT_EXPORT_MODULE(InkDiagnostics)
+ (BOOL)requiresMainQueueSetup { return NO; }

RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(build) {
  NSDictionary *info = NSBundle.mainBundle.infoDictionary;
  NSData *json = [NSJSONSerialization dataWithJSONObject:@{
    @"version": info[@"CFBundleShortVersionString"] ?: @"",
    @"buildNumber": info[@"CFBundleVersion"] ?: @""
  } options:0 error:nil];
  return [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
}

// Null when nothing was saved. An empty text means that the file could not be read.
RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(read:(NSString *)name) {
  NSURL *file = DiagnosticFile(name);
  if (!file) return @"";
  if (![NSFileManager.defaultManager fileExistsAtPath:file.path]) return nil;
  return [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil] ?: @"";
}

RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(write:(NSString *)name text:(NSString *)text) {
  NSURL *file = DiagnosticFile(name);
  return @(file && [text writeToURL:file atomically:YES encoding:NSUTF8StringEncoding error:nil]);
}

RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(remove:(NSString *)name) {
  NSURL *file = DiagnosticFile(name);
  if (!file) return @NO;
  NSFileManager *files = NSFileManager.defaultManager;
  return @(![files fileExistsAtPath:file.path] || [files removeItemAtURL:file error:nil]);
}
@end
