#import <AVFoundation/AVFoundation.h>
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

static NSInteger VideoNumber(id value) {
  return [value isKindOfClass:NSNumber.class] ? [value integerValue] : -1;
}

static BOOL AppendStill(AVAssetWriterInputPixelBufferAdaptor *adapter, NSDictionary *frame,
                        NSInteger width, NSInteger height, NSMutableData *rgba, CMTime time) {
  NSInteger w = VideoNumber(frame[@"w"]), h = VideoNumber(frame[@"h"]);
  if (w < 1 || h < 1 || w > width || h > height) return NO;
  NSData *json = [NSJSONSerialization dataWithJSONObject:frame options:0 error:NULL];
  NSString *request = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
  if (!request || !ink_draw(StudioRoot().UTF8String, request.UTF8String, rgba.mutableBytes, w*h*4)) return NO;

  CVPixelBufferRef buffer = NULL;
  CVPixelBufferPoolRef pool = adapter.pixelBufferPool;
  if (!pool || CVPixelBufferPoolCreatePixelBuffer(NULL, pool, &buffer) != kCVReturnSuccess) return NO;
  BOOL ok = NO;
  if (CVPixelBufferLockBaseAddress(buffer, 0) == kCVReturnSuccess) {
    size_t stride = CVPixelBufferGetBytesPerRow(buffer);
    uint8_t *base = CVPixelBufferGetBaseAddress(buffer);
    memset(base, 255, stride * height);
    const uint8_t *src = rgba.bytes;
    for (NSInteger y = 0; y < h; ++y) {
      uint8_t *dst = base + (y + (height-h)/2) * stride + (width-w)/2 * 4;
      for (NSInteger x = 0; x < w; ++x, src += 4, dst += 4) {
        dst[0] = src[2];
        dst[1] = src[1];
        dst[2] = src[0];
      }
    }
    CVPixelBufferUnlockBaseAddress(buffer, 0);
    ok = [adapter appendPixelBuffer:buffer withPresentationTime:time];
  }
  CVPixelBufferRelease(buffer);
  return ok;
}

static BOOL WriteStills(AVAssetWriter *writer, NSArray *frames, NSInteger width,
                        NSInteger height, NSInteger end) {
  NSDictionary *settings = @{AVVideoCodecKey: AVVideoCodecTypeH264,
                             AVVideoWidthKey: @(width), AVVideoHeightKey: @(height),
                             AVVideoCompressionPropertiesKey: @{AVVideoAverageBitRateKey: @2500000,
                                                                AVVideoAllowFrameReorderingKey: @NO}};
  AVAssetWriterInput *input = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
                                                               outputSettings:settings];
  NSDictionary *attributes = @{(id)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA),
                               (id)kCVPixelBufferWidthKey: @(width), (id)kCVPixelBufferHeightKey: @(height)};
  AVAssetWriterInputPixelBufferAdaptor *adapter =
      [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:input
                                                                      sourcePixelBufferAttributes:attributes];
  if (![writer canAddInput:input]) return NO;
  [writer addInput:input];
  if (![writer startWriting]) return NO;
  [writer startSessionAtSourceTime:kCMTimeZero];
  NSMutableData *rgba = [NSMutableData dataWithLength:width*height*4];
  NSInteger previous = -1;
  for (NSUInteger i = 0; i <= frames.count; ++i) {
    @autoreleasepool {
      // Anchor the final hold even when the encoder infers duration from the preceding still.
      BOOL tail = i == frames.count;
      NSDictionary *frame = tail ? frames.lastObject : frames[i];
      if (![frame isKindOfClass:NSDictionary.class]) return NO;
      NSInteger ms = tail ? end - 50 : VideoNumber(frame[@"timeMs"]);
      if (ms <= previous || ms >= end) return NO;
      previous = ms;
      NSInteger retries = 1000;
      while (!input.readyForMoreMediaData) {
        if (writer.status != AVAssetWriterStatusWriting || --retries == 0) return NO;
        [NSThread sleepForTimeInterval:0.01];
      }
      if (!AppendStill(adapter, frame, width, height, rgba, CMTimeMake(ms, 1000))) return NO;
    }
  }
  [writer endSessionAtSourceTime:CMTimeMake(end, 1000)];
  [input markAsFinished];
  return YES;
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
RCT_EXPORT_METHOD(exportVideo:(NSString *)request resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  NSError *error = nil;
  NSData *data = [request dataUsingEncoding:NSUTF8StringEncoding];
  NSDictionary *plan = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:&error] : nil;
  if (![plan isKindOfClass:NSDictionary.class]) plan = nil;
  NSArray *frames = plan[@"frames"];
  NSInteger width = VideoNumber(plan[@"width"]), height = VideoNumber(plan[@"height"]);
  NSInteger end = VideoNumber(plan[@"endMs"]);
  if (![frames isKindOfClass:NSArray.class] || frames.count < 2 || frames.count > 60 ||
      width < 128 || width > 720 || height < 128 || height > 720 ||
      width % 16 || height % 16 || end < 1 || end > 23000) {
    reject(@"INK_VIDEO", @"Invalid time-lapse", error);
    return;
  }
  NSFileManager *files = NSFileManager.defaultManager;
  NSString *directory = NSTemporaryDirectory();
  for (NSString *file in [files contentsOfDirectoryAtPath:directory error:NULL]) {
    if (![file hasPrefix:@"Inkform-timelapse-"] || ![file hasSuffix:@".mp4"]) continue;
    NSString *path = [directory stringByAppendingPathComponent:file];
    NSDate *modified = [files attributesOfItemAtPath:path error:NULL].fileModificationDate;
    if (modified.timeIntervalSinceNow < -86400) [files removeItemAtPath:path error:NULL];
  }
  NSString *name = [NSString stringWithFormat:@"Inkform-timelapse-%@.mp4", NSUUID.UUID.UUIDString];
  NSURL *url = [NSURL fileURLWithPath:[directory stringByAppendingPathComponent:name]];
  AVAssetWriter *writer = [AVAssetWriter assetWriterWithURL:url fileType:AVFileTypeMPEG4 error:&error];
  if (!writer || !WriteStills(writer, frames, width, height, end)) {
    if (writer.status == AVAssetWriterStatusWriting) [writer cancelWriting];
    [NSFileManager.defaultManager removeItemAtURL:url error:NULL];
    reject(@"INK_VIDEO", @"Could not render time-lapse", error ?: writer.error);
    return;
  }
  [writer finishWritingWithCompletionHandler:^{
    if (writer.status == AVAssetWriterStatusCompleted) {
      resolve(url.path);
    } else {
      [NSFileManager.defaultManager removeItemAtURL:url error:NULL];
      reject(@"INK_VIDEO", @"Could not save time-lapse", writer.error);
    }
  }];
}
RCT_EXPORT_METHOD(run:(NSString *)request resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  NSString *root = StudioRoot();
  NSFileManager *files = NSFileManager.defaultManager;
  NSString *sample = [root stringByAppendingPathComponent:@"aurora.png"];
  NSError *error = nil;
  static BOOL sampleReady = NO;
  if (!sampleReady) {
    // Xcode may package PNGs with a private CgBI chunk. Repair cached copies from older builds too.
    NSData *cached = [NSData dataWithContentsOfFile:sample options:NSDataReadingMappedIfSafe error:nil];
    if (cached.length < 16 || memcmp((const uint8_t *)cached.bytes + 12, "IHDR", 4) != 0) {
      [files createDirectoryAtPath:root withIntermediateDirectories:YES attributes:nil error:&error];
      NSString *source = [NSBundle.mainBundle pathForResource:@"aurora" ofType:@"png"];
      UIImage *artwork = source ? [UIImage imageWithContentsOfFile:source] : nil;
      NSData *png = artwork ? UIImagePNGRepresentation(artwork) : nil;
      if (!png || ![png writeToFile:sample options:NSDataWritingAtomic error:&error]) {
        reject(@"INK_SAMPLE", @"Could not prepare the sample illustration", error);
        return;
      }
    }
    sampleReady = YES;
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
