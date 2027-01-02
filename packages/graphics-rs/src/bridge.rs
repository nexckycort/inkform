use super::{command, crash, preview};
use std::path::Path;

fn run(root: &str, req: &str) -> String {
    std::panic::catch_unwind(|| match command(Path::new(root), req) {
        Ok(value) => value.to_string(),
        Err(e) => serde_json::json!({"error":e.to_string()}).to_string(),
    })
    .unwrap_or_else(|_| {
        crash::recovered();
        r#"{"error":"Engine error"}"#.into()
    })
}
fn draw(root: &str, req: &str, buf: &mut [u8]) -> bool {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        preview(Path::new(root), req, buf).is_ok()
    }))
    .unwrap_or_else(|_| {
        crash::recovered();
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
    #[no_mangle]
    pub extern "system" fn Java_cc_evuo_inkform_Engine_watchCrashes(
        mut env: JNIEnv,
        _: JObject,
        path: JString,
        build: JString,
    ) -> jboolean {
        let Ok(path) = env.get_string(&path).map(String::from) else {
            return 0;
        };
        let Ok(build) = env.get_string(&build).map(String::from) else {
            return 0;
        };
        crate::crash::watch(&path, &build) as jboolean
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
    #[no_mangle]
    unsafe extern "C" fn ink_watch_crashes(path: *const c_char, build: *const c_char) -> bool {
        crate::crash::watch(
            &CStr::from_ptr(path).to_string_lossy(),
            &CStr::from_ptr(build).to_string_lossy(),
        )
    }
    /// A null kind leaves the crash unreported, because JavaScript already sent it.
    #[no_mangle]
    unsafe extern "C" fn ink_record_crash(
        kind: *const c_char,
        message: *const c_char,
        callers: *const usize,
        count: usize,
    ) {
        let kind = (!kind.is_null()).then(|| CStr::from_ptr(kind).to_string_lossy());
        crate::crash::record(
            kind.as_deref(),
            &CStr::from_ptr(message).to_string_lossy(),
            std::slice::from_raw_parts(callers, count),
        );
    }
}
