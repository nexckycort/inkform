//! Names the source line of a Rust panic in the crash report. Copy this file into the app's crate.
//!
//! Call `watch` once, before the first panic can happen. Where the crate catches panics, call
//! `recovered` afterwards, so that a later crash is not blamed on one that was already handled.
use std::{
    ffi::{c_char, CString},
    panic::PanicHookInfo,
    ptr,
};

type Note = unsafe extern "C" fn(*const c_char, *const c_char);

/// Android loads the recorder as another library, so its address is looked up when it runs.
#[cfg(target_os = "android")]
fn recorder() -> Option<Note> {
    use std::{ffi::c_void, sync::OnceLock};
    extern "C" {
        fn dlopen(name: *const c_char, flags: i32) -> *mut c_void;
        fn dlsym(library: *mut c_void, name: *const c_char) -> *mut c_void;
    }
    static NOTE: OnceLock<Option<Note>> = OnceLock::new();
    *NOTE.get_or_init(|| unsafe {
        const LAZY: i32 = 1;
        let library = dlopen(c"libnexocrash.so".as_ptr(), LAZY);
        if library.is_null() {
            return None;
        }
        let found = dlsym(library, c"nexo_crash_note".as_ptr());
        (!found.is_null()).then(|| std::mem::transmute::<*mut c_void, Note>(found))
    })
}
#[cfg(not(target_os = "android"))]
fn recorder() -> Option<Note> {
    extern "C" {
        fn nexo_crash_note(kind: *const c_char, message: *const c_char);
    }
    Some(nexo_crash_note)
}

pub fn watch() {
    let next = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        note(info);
        next(info);
    }));
}

pub fn recovered() {
    if let Some(note) = recorder() {
        unsafe { note(ptr::null(), ptr::null()) };
    }
}

/// Formatted messages can quote the user's content, so only literal ones are kept.
fn note(info: &PanicHookInfo) {
    let (Some(place), Some(note)) = (info.location(), recorder()) else {
        return;
    };
    let literal = info.payload().downcast_ref::<&'static str>();
    // Rust raises a second panic, from core, when the first one cannot unwind.
    if place.file().ends_with("core/src/panicking.rs") && literal.is_some() {
        return;
    }
    let file = place.file().rsplitn(4, '/').take(3).collect::<Vec<_>>();
    let file = file.into_iter().rev().collect::<Vec<_>>().join("/");
    let text = format!("{} ({file}:{})", literal.unwrap_or(&"Panic"), place.line());
    if let Ok(text) = CString::new(text) {
        unsafe { note(c"RustPanic".as_ptr(), text.as_ptr()) };
    }
}
