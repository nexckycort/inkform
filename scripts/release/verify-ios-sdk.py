"""Check the signed app before publishing the IPA or submitting to Apple."""

import plistlib
import re
import sys
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as ipa:
    (manifest,) = [
        name for name in ipa.namelist() if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", name)
    ]
    info = plistlib.loads(ipa.read(manifest))

sdk = info.get("DTSDKName", "")
xcode = info.get("DTXcode", "")
print(f"Signed app SDK: {sdk}, DTXcode: {xcode}")
match = re.fullmatch(r"iphoneos(\d+)(?:\.\d+)*", sdk)
if not match or int(match[1]) < 27 or not xcode.isdecimal() or int(xcode) < 2700:
    sys.exit("Expected a device build with iOS SDK 27+ and Xcode 27+")
