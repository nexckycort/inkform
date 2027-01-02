use super::{command, preview};
use std::path::Path;

/// The Nexo SDK records crashes in the apps only. Tests on a computer do not link it.
#[cfg(any(target_os = "android", target_os = "ios"))]
mod panics {
    pub use crate::nexo_panic::recovered;
    pub fn watch() {
        static ONCE: std::sync::Once = std::sync::Once::new();
        ONCE.call_once(crate::nexo_panic::watch);
    }
}
#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod panics {
    pub fn recovered() {}
    pub fn watch() {}
}

fn run(root: &str, req: &str) -> String {
    panics::watch();
    std::panic::catch_unwind(|| match command(Path::new(root), req) {
        Ok(value) => value.to_string(),
        Err(e) => serde_json::json!({"error":e.to_string()}).to_string(),
    })
    .unwrap_or_else(|_| {
        panics::recovered();
        r#"{"error":"Engine error"}"#.into()
    })
}
fn draw(root: &str, req: &str, buf: &mut [u8]) -> bool {
    panics::watch();
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        preview(Path::new(root), req, buf).is_ok()
    }))
    .unwrap_or_else(|_| {
        panics::recovered();
        false
    })
}

#[cfg(target_os = "android")]
mod android {
    use jni::{
        objects::{JByteBuffer, JObject, JString},
        sys::{jboolean, jstring},
        JNIEnv,
    };
    #[no_mangle]
    pub extern "system" fn Java_cc_evuo_inkform_Engine_command(
        mut env: JNIEnv,
        _: JObject,
        dir: JString,
        req: JString,
    ) -> jstring {
        let Ok(root) = env.get_string(&dir).map(String::from) else {
            return std::ptr::null_mut();
        };
        let Ok(request) = env.get_string(&req).map(String::from) else {
            return std::ptr::null_mut();
        };
        env.new_string(super::run(&root, &request))
            .map(|s| s.into_raw())
            .unwrap_or_default()
    }
    #[no_mangle]
    pub extern "system" fn Java_cc_evuo_inkform_Engine_draw(
        mut env: JNIEnv,
        _: JObject,
        dir: JString,
        req: JString,
        buf: JByteBuffer,
    ) -> jboolean {
        let Ok(root) = env.get_string(&dir).map(String::from) else {
            return 0;
        };
        let Ok(request) = env.get_string(&req).map(String::from) else {
            return 0;
        };
        let Ok(ptr) = env.get_direct_buffer_address(&buf) else {
            return 0;
        };
        let Ok(len) = env.get_direct_buffer_capacity(&buf) else {
            return 0;
        };
        // The worker owns this direct buffer for the duration of the call.
        super::draw(&root, &request, unsafe {
            std::slice::from_raw_parts_mut(ptr, len)
        }) as jboolean
    }
}

#[cfg(not(target_os = "android"))]
mod apple {
    use std::ffi::{c_char, CStr, CString};
    #[no_mangle]
    unsafe extern "C" fn ink_command(root: *const c_char, req: *const c_char) -> *mut c_char {
        let output = super::run(
            &CStr::from_ptr(root).to_string_lossy(),
            &CStr::from_ptr(req).to_string_lossy(),
        );
        CString::new(output).unwrap().into_raw()
    }
    #[no_mangle]
    unsafe extern "C" fn ink_free(ptr: *mut c_char) {
        drop(CString::from_raw(ptr));
    }
    #[no_mangle]
    unsafe extern "C" fn ink_draw(
        root: *const c_char,
        req: *const c_char,
        ptr: *mut u8,
        len: usize,
    ) -> bool {
        super::draw(
            &CStr::from_ptr(root).to_string_lossy(),
            &CStr::from_ptr(req).to_string_lossy(),
            std::slice::from_raw_parts_mut(ptr, len),
        )
    }
}
