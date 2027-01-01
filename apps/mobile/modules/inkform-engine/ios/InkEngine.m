#import <React/RCTConstants.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTViewManager.h>
#import <UIKit/UIKit.h>

extern char *ink_command(const char *, const char *);
extern void ink_free(char *);
extern bool ink_draw(const char *, const char *, uint8_t *, size_t);

static NSString *StudioRoot(void) {
  NSString *dir = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
  return [dir stringByAppendingPathComponent:@"studio"];
}

@interface InkEngine : NSObject <RCTBridgeModule>
@end
@implementation InkEngine
RCT_EXPORT_MODULE(InkEngine)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue {
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{queue = dispatch_queue_create("cc.evuo.inkform.commands", DISPATCH_QUEUE_SERIAL);});
  return queue;
}
RCT_EXPORT_METHOD(run:(NSString *)request resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  NSString *root = StudioRoot();
  NSFileManager *files = NSFileManager.defaultManager;
  NSString *sample = [root stringByAppendingPathComponent:@"aurora.png"];
  NSError *error = nil;
  if (![files fileExistsAtPath:sample]) {
    [files createDirectoryAtPath:root withIntermediateDirectories:YES attributes:nil error:&error];
    NSString *source = [NSBundle.mainBundle pathForResource:@"aurora" ofType:@"png"];
    if (!source || ![files copyItemAtPath:source toPath:sample error:&error]) {
      reject(@"INK_SAMPLE", @"Could not load the sample illustration", error); return;
    }
  }
  char *value = ink_command(root.UTF8String, request.UTF8String);
  NSString *result = [NSString stringWithUTF8String:value];
  ink_free(value);
  resolve(result);
}
@end

@interface InkPreview : UIImageView
@property(nonatomic,copy) NSString *frameData;
@property(nonatomic,strong) dispatch_queue_t worker;
@end
@implementation InkPreview
+ (void)load { RCTSetDispatchW3CPointerEvents(YES); }
- (instancetype)init {
  if ((self = [super initWithFrame:CGRectZero])) {
    _worker = dispatch_queue_create("cc.evuo.inkform.frames", DISPATCH_QUEUE_SERIAL);
  }
  return self;
}
- (void)setFrameData:(NSString *)value {
  if (!value) return;
  @synchronized(self) {
    BOOL scheduled = _frameData != nil;
    _frameData = [value copy];
    if (scheduled) return;
  }
  dispatch_async(_worker, ^{
    @autoreleasepool {
      NSString *request;
      @synchronized(self) {
        request = self->_frameData;
        self->_frameData = nil;
      }
      NSDictionary *frame = [NSJSONSerialization JSONObjectWithData:[request dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
      NSInteger w = [frame[@"w"] integerValue], h = [frame[@"h"] integerValue];
      if (w < 1 || h < 1 || w > 2048 || h > 2048) return;
      NSMutableData *pixels = [NSMutableData dataWithLength:w*h*4];
      if (!ink_draw(StudioRoot().UTF8String, request.UTF8String, pixels.mutableBytes, pixels.length)) return;
      CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
      CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)pixels);
      CGImageRef image = CGImageCreate(w,h,8,32,w*4,rgb,kCGImageAlphaPremultipliedLast|kCGBitmapByteOrder32Big,provider,NULL,true,kCGRenderingIntentDefault);
      UIImage *bitmap = [UIImage imageWithCGImage:image];
      CGImageRelease(image);
      CGDataProviderRelease(provider);
      CGColorSpaceRelease(rgb);
      dispatch_async(dispatch_get_main_queue(), ^{ self.image = bitmap; });
    }
  });
}
@end

@interface InkCanvasManager : RCTViewManager
@end
@implementation InkCanvasManager
RCT_EXPORT_MODULE(InkCanvas)
RCT_EXPORT_VIEW_PROPERTY(frameData, NSString)
- (UIView *)view { return [InkPreview new]; }
@end
