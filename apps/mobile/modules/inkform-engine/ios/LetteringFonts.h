#import <CommonCrypto/CommonDigest.h>
#import <CoreText/CoreText.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static NSString *FontDirectory(void) {
  NSString *dir = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
  return [dir stringByAppendingPathComponent:@"lettering-fonts"];
}

static BOOL ValidFontID(NSString *key) {
  NSCharacterSet *hex = [NSCharacterSet characterSetWithCharactersInString:@"0123456789abcdef"];
  return key.length == 64 && [key rangeOfCharacterFromSet:hex.invertedSet].location == NSNotFound;
}

static UIFont *LetteringFace(NSData *data) {
  if (!data.length) return nil;
  CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)data);
  if (!provider) return nil;
  CGFontRef face = CGFontCreateWithDataProvider(provider);
  CGDataProviderRelease(provider);
  if (!face) return nil;
  CTFontRef font = CTFontCreateWithGraphicsFont(face, 256, NULL, NULL);
  CGFontRelease(face);
  return CFBridgingRelease(font);
}

static UIFont *LetteringFont(NSString *name) {
  if (![name hasPrefix:@"local:"]) return name.length ? [UIFont fontWithName:name size:256] : nil;
  NSString *key = [name substringFromIndex:6];
  if (!ValidFontID(key)) return nil;
  static NSString *cachedKey;
  static UIFont *cachedFace;
  if ([key isEqualToString:cachedKey]) return cachedFace;
  NSString *path = [FontDirectory() stringByAppendingPathComponent:key];
  cachedFace = LetteringFace([NSData dataWithContentsOfFile:path options:NSDataReadingMappedIfSafe error:NULL]);
  cachedKey = cachedFace ? [key copy] : nil;
  return cachedFace;
}

static NSString *InstallFont(NSURL *url) {
  NSNumber *size = nil;
  if (!url.isFileURL || ![url getResourceValue:&size forKey:NSURLFileSizeKey error:NULL] ||
      size.unsignedLongLongValue > 16 * 1024 * 1024) return nil;
  NSData *data = [NSData dataWithContentsOfURL:url];
  if (data.length < 12 || data.length > 16 * 1024 * 1024 ||
      (memcmp(data.bytes, "\0\1\0\0", 4) && memcmp(data.bytes, "OTTO", 4) && memcmp(data.bytes, "true", 4)) ||
      !LetteringFace(data)) return nil;
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, hash);
  NSMutableString *key = [NSMutableString string];
  for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; ++i) [key appendFormat:@"%02x", hash[i]];
  NSString *dir = FontDirectory();
  if (![NSFileManager.defaultManager createDirectoryAtPath:dir withIntermediateDirectories:YES
                                                attributes:nil error:NULL]) return nil;
  NSString *path = [dir stringByAppendingPathComponent:key];
  NSString *name = url.lastPathComponent.stringByDeletingPathExtension;
  if (![data writeToFile:path atomically:YES] ||
      ![name writeToFile:[path stringByAppendingPathExtension:@"txt"] atomically:YES
                encoding:NSUTF8StringEncoding error:NULL]) return nil;
  return key;
}

static NSArray *LocalFonts(void) {
  NSString *dir = FontDirectory();
  NSMutableArray *fonts = [NSMutableArray array];
  for (NSString *key in [NSFileManager.defaultManager contentsOfDirectoryAtPath:dir error:NULL]) {
    if (!ValidFontID(key)) continue;
    NSString *path = [[dir stringByAppendingPathComponent:key] stringByAppendingPathExtension:@"txt"];
    NSString *name = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:NULL];
    if (name) [fonts addObject:@{@"id":key, @"name":name}];
  }
  return fonts;
}
