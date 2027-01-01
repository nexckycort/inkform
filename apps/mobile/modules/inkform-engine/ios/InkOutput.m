#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import "LetteringFonts.h"

extern char *ink_command(const char *, const char *);
extern void ink_free(char *);

static NSString *OutputRoot(void) {
  NSString *dir = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
  return [dir stringByAppendingPathComponent:@"studio"];
}

static NSData *LetteringPNG(NSString *text, UIFont *font, double tracking, BOOL preview) {
  NSMutableDictionary *attributes = [@{NSFontAttributeName: font,
                                       NSForegroundColorAttributeName: UIColor.blackColor} mutableCopy];
  if (tracking != 0) attributes[NSKernAttributeName] = @(tracking * font.pointSize * (tracking < 0 ? 0.12 : 0.5));
  NSStringDrawingOptions options = NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingUsesFontLeading;
  CGRect bounds = [text boundingRectWithSize:CGSizeMake(CGFLOAT_MAX, CGFLOAT_MAX)
                                    options:options attributes:attributes context:nil];
  if (bounds.size.width <= 0 || bounds.size.height <= 0) return nil;
  NSMutableParagraphStyle *style = [NSMutableParagraphStyle new];
  style.alignment = NSTextAlignmentCenter;
  attributes[NSParagraphStyleAttributeName] = style;
  CGFloat margin = font.pointSize * 0.3;
  CGRect rect = CGRectMake(margin, margin, ceil(bounds.size.width) + 1, ceil(bounds.size.height) + 1);
  CGFloat width = CGRectGetMaxX(rect) + margin;
  CGFloat height = CGRectGetMaxY(rect) + margin;
  CGFloat scale = MIN(3072.0 / width, 1536.0 / height) / (preview ? 4 : 1);
  CGSize size = CGSizeMake(MIN(3072, ceil(width * scale)), MIN(1536, ceil(height * scale)));
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = 1;
  format.opaque = NO;
  format.preferredRange = UIGraphicsImageRendererFormatRangeStandard;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:size format:format];
  return [renderer PNGDataWithActions:^(UIGraphicsImageRendererContext *context) {
    CGContextScaleCTM(context.CGContext, scale, scale);
    [text drawWithRect:rect options:options attributes:attributes context:nil];
  }];
}

@interface InkOutput : NSObject <RCTBridgeModule, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate>
@property(nonatomic, strong) UIDocumentPickerViewController *fontPicker;
@property(nonatomic, copy) RCTPromiseResolveBlock fontResolve;
@property(nonatomic, copy) RCTPromiseRejectBlock fontReject;
@end

@implementation InkOutput
RCT_EXPORT_MODULE(InkOutput)
+ (BOOL)requiresMainQueueSetup { return NO; }

- (dispatch_queue_t)methodQueue {
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ queue = dispatch_queue_create("cc.evuo.inkform.output", DISPATCH_QUEUE_SERIAL); });
  return queue;
}

RCT_EXPORT_METHOD(printers:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  resolve([[NSUserDefaults standardUserDefaults] objectForKey:@"InkOutput.printers"] ?: @"[]");
}

RCT_EXPORT_METHOD(savePrinters:(NSString *)value resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject) {
  [[NSUserDefaults standardUserDefaults] setObject:value forKey:@"InkOutput.printers"];
  resolve(nil);
}

RCT_EXPORT_METHOD(localFonts:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  resolve(LocalFonts());
}

RCT_EXPORT_METHOD(importFont:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  dispatch_async(dispatch_get_main_queue(), ^{
    UIViewController *host = RCTPresentedViewController();
    if (self.fontPicker || !host.view.window || host.isBeingDismissed || host.presentedViewController) {
      reject(@"INK_FONT", @"The file picker is unavailable.", nil);
      return;
    }
    UIDocumentPickerViewController *picker =
      [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeData] asCopy:YES];
    self.fontPicker = picker;
    self.fontResolve = resolve;
    self.fontReject = reject;
    picker.delegate = self;
    picker.presentationController.delegate = self;
    [host presentViewController:picker animated:YES completion:nil];
    if (!picker.presentingViewController) [self documentPickerWasCancelled:picker];
  });
}

- (void)documentPicker:(UIDocumentPickerViewController *)picker didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
  if (!picker || picker != self.fontPicker) return;
  RCTPromiseResolveBlock resolve = self.fontResolve;
  RCTPromiseRejectBlock reject = self.fontReject;
  self.fontPicker = nil;
  self.fontResolve = nil;
  self.fontReject = nil;
  NSURL *url = urls.firstObject;
  if (!url) { resolve(nil); return; }
  dispatch_async(self.methodQueue, ^{
    NSString *key = InstallFont(url);
    [NSFileManager.defaultManager removeItemAtURL:url error:NULL];
    if (key) resolve(key);
    else reject(@"INK_FONT", @"Choose a valid TTF or OTF file up to 16 MiB.", nil);
  });
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)picker {
  [self documentPicker:picker didPickDocumentsAtURLs:@[]];
}

- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
  if (self.fontPicker == controller.presentedViewController) [self documentPickerWasCancelled:self.fontPicker];
}

RCT_EXPORT_METHOD(lettering:(NSString *)text font:(NSString *)name
                  tracking:(double)tracking curve:(double)curve warp:(double)warp preview:(BOOL)preview
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  @autoreleasepool {
    NSCharacterSet *whitespace = NSCharacterSet.whitespaceAndNewlineCharacterSet;
    if (!isfinite(tracking) || fabs(tracking) > 1 || !text.length || text.length > 80 || ![text stringByTrimmingCharactersInSet:whitespace].length ||
        [text componentsSeparatedByCharactersInSet:NSCharacterSet.newlineCharacterSet].count > 4) {
      reject(@"INK_LETTERING", @"Use up to 80 characters across four lines.", nil);
      return;
    }
    UIFont *font = LetteringFont(name);
    if (!font) {
      reject(@"INK_LETTERING", @"Choose a font available on this device.", nil);
      return;
    }
    NSData *png = LetteringPNG(text, font, tracking, preview);
    NSString *file = [NSUUID.UUID.UUIDString stringByAppendingPathExtension:@"png"];
    NSString *path = [NSTemporaryDirectory() stringByAppendingPathComponent:file];
    NSError *error = nil;
    if (![png writeToFile:path options:NSDataWritingAtomic error:&error]) {
      reject(@"INK_LETTERING", @"Could not create lettering.", error);
      return;
    }
    NSData *payload = [NSJSONSerialization dataWithJSONObject:@{@"op": @"lettering", @"path": path,
        @"curve": @(curve), @"warp": @(warp), @"preview": @(preview)}
                                                     options:0 error:&error];
    NSString *request = [[NSString alloc] initWithData:payload encoding:NSUTF8StringEncoding];
    char *value = request ? ink_command(OutputRoot().UTF8String, request.UTF8String) : NULL;
    [NSFileManager.defaultManager removeItemAtPath:path error:NULL];
    NSData *data = value ? [NSData dataWithBytes:value length:strlen(value)] : nil;
    if (value) ink_free(value);
    NSDictionary *image = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:&error] : nil;
    if (![image isKindOfClass:NSDictionary.class] || image[@"error"]) {
      reject(@"INK_LETTERING", @"Could not import lettering.", error);
      return;
    }
    if (preview) resolve([NSURL fileURLWithPath:image[@"path"]].absoluteString);
    else resolve(image);
  }
}

RCT_EXPORT_METHOD(print:(NSString *)path
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  NSString *parent = path.stringByResolvingSymlinksInPath.stringByDeletingLastPathComponent;
  if (!path.isAbsolutePath || ![path.pathExtension isEqualToString:@"pdf"] ||
      ![parent isEqualToString:OutputRoot().stringByResolvingSymlinksInPath] ||
      ![NSFileManager.defaultManager isReadableFileAtPath:path]) {
    reject(@"INK_PRINT", @"Choose an exported PDF.", nil);
    return;
  }
  NSURL *url = [NSURL fileURLWithPath:path];
  dispatch_async(dispatch_get_main_queue(), ^{
    UIView *view = RCTPresentedViewController().view;
    if (!view.window || !UIPrintInteractionController.isPrintingAvailable ||
        ![UIPrintInteractionController canPrintURL:url]) {
      reject(@"INK_PRINT", @"System printing is unavailable for this PDF.", nil);
      return;
    }
    UIPrintInfo *info = [UIPrintInfo printInfo];
    info.jobName = path.lastPathComponent;
    info.outputType = UIPrintInfoOutputGeneral;
    info.duplex = UIPrintInfoDuplexNone;
    UIPrintInteractionController *printer = UIPrintInteractionController.sharedPrintController;
    printer.printInfo = info;
    printer.printingItem = url;
    BOOL shown;
    if (UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPad) {
      CGRect anchor = CGRectMake(CGRectGetMidX(view.bounds), CGRectGetMaxY(view.bounds) - 1, 1, 1);
      shown = [printer presentFromRect:anchor inView:view animated:YES completionHandler:nil];
    } else {
      shown = [printer presentAnimated:YES completionHandler:nil];
    }
    if (shown) resolve(nil);
    else reject(@"INK_PRINT", @"Could not open the print dialog.", nil);
  });
}
@end
