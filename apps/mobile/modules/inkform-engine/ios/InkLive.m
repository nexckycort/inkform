#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTViewManager.h>
#import <UIKit/UIKit.h>
#import "InkPatch.h"

static BOOL IsLiveDesign(NSString *path) {
  NSString *root = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
  NSString *name = path.lastPathComponent;
  return [name hasPrefix:@"Inkform-"] && [name hasSuffix:@".png"] &&
    [path.stringByDeletingLastPathComponent isEqualToString:[root stringByAppendingPathComponent:@"studio"]];
}

@interface LiveFiles : NSObject <RCTBridgeModule>
@end
@implementation LiveFiles
RCT_EXPORT_MODULE(LiveFiles)
+ (BOOL)requiresMainQueueSetup { return NO; }
RCT_EXPORT_METHOD(remove:(NSString *)path) {
  if (IsLiveDesign(path)) [NSFileManager.defaultManager removeItemAtPath:path error:NULL];
}
@end

static UIImage *LoadInk(NSString *path) {
  if (!IsLiveDesign(path)) return nil;
  CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], NULL);
  if (!source) return nil;
  NSDictionary *options = @{
    (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
    (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @1536,
    (__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES
  };
  CGImageRef thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
  CFRelease(source);
  if (!thumbnail) return nil;
  UIImage *result = [UIImage imageWithCGImage:thumbnail];
  CGImageRelease(thumbnail);
  return result;
}

typedef struct {
  InkPatch patch;
  CGSize view;
  CGPoint center;
  NSUInteger token;
  int misses;
  BOOL follow, reported, idle;
} LiveAnchor;

@interface InkLiveView : UIView <AVCaptureVideoDataOutputSampleBufferDelegate>
@property(nonatomic, copy) NSString *designPath;
@property(nonatomic, assign) CGFloat inkSize, inkAngle, inkOpacity;
@property(nonatomic, assign) BOOL follow;
@property(nonatomic, assign) NSInteger recenter;
@property(nonatomic, copy) RCTDirectEventBlock onCameraStatus;
@end

@implementation InkLiveView {
  UIImageView *_ink;
  AVCaptureVideoPreviewLayer *_preview;
  AVCaptureVideoDataOutput *_output;
  dispatch_queue_t _worker;
  NSUInteger _sessionID, _token;
  BOOL _opening, _asking, _dragging;
  NSString *_lastStatus;
  CGSize _size;
  AVCaptureVideoOrientation _orientation;
  LiveAnchor _target;
}

- (instancetype)init {
  if ((self = [super initWithFrame:CGRectZero])) {
    self.clipsToBounds = YES;
    _worker = dispatch_queue_create("cc.evuo.inkform.live", DISPATCH_QUEUE_SERIAL);
    _ink = [UIImageView new];
    _ink.contentMode = UIViewContentModeScaleAspectFit;
    [self addSubview:_ink];
    NSNotificationCenter *events = NSNotificationCenter.defaultCenter;
    [events addObserver:self selector:@selector(pause:) name:UIApplicationWillResignActiveNotification object:nil];
    [events addObserver:self selector:@selector(resume:) name:UIApplicationDidBecomeActiveNotification object:nil];
    [events addObserver:self selector:@selector(failed:) name:AVCaptureSessionRuntimeErrorNotification object:nil];
    [events addObserver:self selector:@selector(failed:) name:AVCaptureSessionWasInterruptedNotification object:nil];
  }
  return self;
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  if (self.window) [self start];
  else [self stop];
}

- (void)pause:(NSNotification *)event { [self stop]; }
- (void)resume:(NSNotification *)event { [self start]; }

- (void)failed:(NSNotification *)event {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_preview.session == event.object && self.window) {
      [self stop];
      [self report:@"unavailable"];
    }
  });
}

- (void)report:(NSString *)status {
  if ([_lastStatus isEqualToString:status]) return;
  _lastStatus = status;
  if (_onCameraStatus) _onCameraStatus(@{@"status":status});
}

- (void)setDesignPath:(NSString *)path {
  if ([_designPath isEqualToString:path]) return;
  _designPath = [path copy];
  _ink.image = nil;
  if (!path) { [self stop]; return; }
  dispatch_async(_worker, ^{
    UIImage *image = LoadInk(path);
    dispatch_async(dispatch_get_main_queue(), ^{
      if (![self.designPath isEqualToString:path]) return;
      if (!image) { [self report:@"invalid"]; return; }
      self->_ink.image = image;
      [self start];
    });
  });
}

- (void)stop {
  ++_sessionID;
  ++_token;
  _opening = NO;
  _dragging = NO;
  _lastStatus = nil;
  AVCaptureSession *session = _preview.session;
  AVCaptureVideoDataOutput *output = _output;
  [_preview removeFromSuperlayer];
  _preview = nil;
  _output = nil;
  dispatch_async(_worker, ^{
    [output setSampleBufferDelegate:nil queue:NULL];
    [session stopRunning];
    self->_target = (LiveAnchor){0};
  });
}

- (void)start {
  if (!self.window || !_ink.image || _opening || _preview || _asking ||
      UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;
  AVAuthorizationStatus permission = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo];
  if (permission == AVAuthorizationStatusNotDetermined) {
    _asking = YES;
    [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo completionHandler:^(BOOL granted) {
      dispatch_async(dispatch_get_main_queue(), ^{
        self->_asking = NO;
        if (!self.window) return;
        if (granted) [self start];
        else [self report:@"denied"];
      });
    }];
    return;
  }
  if (permission != AVAuthorizationStatusAuthorized) { [self report:@"denied"]; return; }
  NSUInteger sessionID = ++_sessionID;
  _opening = YES;
  dispatch_async(_worker, ^{
    AVCaptureDevice *rear = [AVCaptureDevice defaultDeviceWithDeviceType:AVCaptureDeviceTypeBuiltInWideAngleCamera
      mediaType:AVMediaTypeVideo position:AVCaptureDevicePositionBack];
    AVCaptureDeviceInput *input = rear ? [AVCaptureDeviceInput deviceInputWithDevice:rear error:NULL] : nil;
    AVCaptureSession *session = [AVCaptureSession new];
    AVCaptureVideoDataOutput *output = [AVCaptureVideoDataOutput new];
    output.alwaysDiscardsLateVideoFrames = YES;
    output.videoSettings = @{(__bridge NSString *)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)};
    if (!input || ![session canAddInput:input]) {
      dispatch_async(dispatch_get_main_queue(), ^{
        if (self->_sessionID == sessionID) [self report:@"unavailable"];
      });
      return;
    }
    [session addInput:input];
    if ([session canSetSessionPreset:AVCaptureSessionPreset640x480])
      session.sessionPreset = AVCaptureSessionPreset640x480;
    if (![session canAddOutput:output]) {
      dispatch_async(dispatch_get_main_queue(), ^{
        if (self->_sessionID == sessionID) [self report:@"unavailable"];
      });
      return;
    }
    [session addOutput:output];
    dispatch_async(dispatch_get_main_queue(), ^{
      if (self->_sessionID != sessionID || !self.window) return;
      self->_opening = NO;
      self->_output = output;
      self->_preview = [AVCaptureVideoPreviewLayer layerWithSession:session];
      self->_preview.videoGravity = AVLayerVideoGravityResizeAspectFill;
      [self.layer insertSublayer:self->_preview atIndex:0];
      [self orient];
      dispatch_async(self->_worker, ^{
        [output setSampleBufferDelegate:self queue:self->_worker];
        [session startRunning];
        if (!session.isRunning) dispatch_async(dispatch_get_main_queue(), ^{
          if (self->_sessionID == sessionID) [self report:@"unavailable"];
        });
      });
    });
  });
}

- (AVCaptureVideoOrientation)orientation {
  switch (self.window.windowScene.interfaceOrientation) {
    case UIInterfaceOrientationLandscapeLeft: return AVCaptureVideoOrientationLandscapeLeft;
    case UIInterfaceOrientationLandscapeRight: return AVCaptureVideoOrientationLandscapeRight;
    case UIInterfaceOrientationPortraitUpsideDown: return AVCaptureVideoOrientationPortraitUpsideDown;
    default: return AVCaptureVideoOrientationPortrait;
  }
}

- (void)layoutSubviews {
  [super layoutSubviews];
  CGSize next = self.bounds.size;
  if (CGSizeEqualToSize(next, _size) && self.orientation == _orientation) return;
  _ink.bounds = self.bounds;
  _ink.center = CGPointMake(_size.width ? _ink.center.x * next.width / _size.width : next.width / 2,
                           _size.height ? _ink.center.y * next.height / _size.height : next.height / 2);
  _size = next;
  [self orient];
}

- (void)orient {
  _orientation = self.orientation;
  _preview.frame = self.bounds;
  AVCaptureVideoOrientation angle = _orientation;
  if (_preview.connection.isVideoOrientationSupported) _preview.connection.videoOrientation = angle;
  AVCaptureVideoDataOutput *output = _output;
  dispatch_async(_worker, ^{
    AVCaptureConnection *connection = [output connectionWithMediaType:AVMediaTypeVideo];
    if (connection.isVideoOrientationSupported) connection.videoOrientation = angle;
  });
  [self anchor];
}

- (void)anchor {
  LiveAnchor next = {.view = _size, .center = _ink.center, .token = ++_token, .follow = _follow};
  next.idle = _dragging || !_preview || _size.width <= 0 || _size.height <= 0;
  dispatch_async(_worker, ^{ self->_target = next; });
}

- (void)captureOutput:(AVCaptureOutput *)output didOutputSampleBuffer:(CMSampleBufferRef)sample
       fromConnection:(AVCaptureConnection *)connection {
  LiveAnchor *a = &_target;
  if (a->idle) return;
  NSString *status = @"manual";
  CGPoint center = a->center;
  if (a->follow) {
    CVPixelBufferRef buffer = CMSampleBufferGetImageBuffer(sample);
    if (!buffer || CVPixelBufferGetPlaneCount(buffer) < 1) return;
    int w = (int)CVPixelBufferGetWidthOfPlane(buffer, 0);
    int h = (int)CVPixelBufferGetHeightOfPlane(buffer, 0);
    CGFloat scale = MAX(a->view.width / w, a->view.height / h);
    CGFloat dx = (a->view.width - w * scale) / 2, dy = (a->view.height - h * scale) / 2;
    if (!a->reported) {
      a->patch.x = (int)lround((center.x - dx) / scale);
      a->patch.y = (int)lround((center.y - dy) / scale);
    }
    if (CVPixelBufferLockBaseAddress(buffer, kCVPixelBufferLock_ReadOnly) != kCVReturnSuccess) return;
    const uint8_t *pixels = CVPixelBufferGetBaseAddressOfPlane(buffer, 0);
    BOOL valid = pixels && InkFollow(&a->patch, pixels, w, h, (int)CVPixelBufferGetBytesPerRowOfPlane(buffer, 0));
    CVPixelBufferUnlockBaseAddress(buffer, kCVPixelBufferLock_ReadOnly);
    if (!valid && a->reported && ++a->misses < 3) return;
    CGPoint point = CGPointMake(a->patch.x * scale + dx, a->patch.y * scale + dy);
    if (valid && CGRectContainsPoint((CGRect){CGPointZero, a->view}, point)) {
      center = point;
      a->misses = 0;
      status = @"tracking";
    } else status = @"lost";
  }
  a->reported = YES;
  a->idle = ![status isEqualToString:@"tracking"];
  NSUInteger token = a->token;
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_token != token) return;
    if ([status isEqualToString:@"tracking"]) self->_ink.center = center;
    [self report:status];
  });
}

- (void)setInkSize:(CGFloat)size { _inkSize = size; [self transformInk]; }
- (void)setInkAngle:(CGFloat)angle { _inkAngle = angle; [self transformInk]; }
- (void)transformInk {
  _ink.transform = CGAffineTransformScale(CGAffineTransformMakeRotation(_inkAngle * M_PI / 180), _inkSize, _inkSize);
}
- (void)setInkOpacity:(CGFloat)value { _inkOpacity = value; _ink.alpha = value; }
- (void)setFollow:(BOOL)value { _follow = value; [self anchor]; }
- (void)setRecenter:(NSInteger)value {
  _recenter = value;
  _ink.center = CGPointMake(_size.width / 2, _size.height / 2);
  [self anchor];
}
- (void)move:(UITouch *)touch {
  CGPoint point = [touch locationInView:self];
  _ink.center = CGPointMake(MIN(MAX(point.x, 0), _size.width), MIN(MAX(point.y, 0), _size.height));
}
- (void)touchesBegan:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
  _dragging = YES;
  [self anchor];
  [self move:touches.anyObject];
}
- (void)touchesMoved:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event { [self move:touches.anyObject]; }
- (void)touchesEnded:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
  [self move:touches.anyObject];
  _dragging = NO;
  [self anchor];
}
- (void)touchesCancelled:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
  _dragging = NO;
  [self anchor];
}
@end

@interface InkLiveManager : RCTViewManager
@end
@implementation InkLiveManager
RCT_EXPORT_MODULE(InkLive)
RCT_EXPORT_VIEW_PROPERTY(designPath, NSString)
RCT_EXPORT_VIEW_PROPERTY(inkSize, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(inkAngle, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(inkOpacity, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(follow, BOOL)
RCT_EXPORT_VIEW_PROPERTY(recenter, NSInteger)
RCT_EXPORT_VIEW_PROPERTY(onCameraStatus, RCTDirectEventBlock)
- (UIView *)view { return [InkLiveView new]; }
@end
