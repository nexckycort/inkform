//! Saves why the process died, for the next start to report.
//!
//! Signal handlers only use preallocated memory and plain system calls. Each part reaches the file
//! as soon as it is known, so a failure while unwinding keeps what was already written.
mod stack;
#[cfg(test)]
mod tests;

use libc::{c_int, c_void, siginfo_t};
use std::{
    ffi::CString,
    mem,
    panic::PanicHookInfo,
    ptr,
    sync::{
        atomic::{AtomicUsize, Ordering::SeqCst},
        Mutex, OnceLock,
    },
};

const SIGNALS: [(c_int, &str); 7] = [
    (libc::SIGABRT, "SIGABRT"),
    (libc::SIGSEGV, "SIGSEGV"),
    (libc::SIGBUS, "SIGBUS"),
    (libc::SIGILL, "SIGILL"),
    (libc::SIGFPE, "SIGFPE"),
    (libc::SIGTRAP, "SIGTRAP"),
    (libc::SIGSYS, "SIGSYS"),
];
const IDLE: usize = 0;
const DONE: usize = 1;
const UNWIND_SECONDS: u32 = 3;

struct Watch {
    path: CString,
    build: String,
    previous: [libc::sigaction; SIGNALS.len()],
}
static WATCH: OnceLock<Watch> = OnceLock::new();
/// `IDLE`, `DONE` or the thread that is writing the report.
static RECORDER: AtomicUsize = AtomicUsize::new(IDLE);
static PANIC: Mutex<Option<(usize, String)>> = Mutex::new(None);

fn thread() -> usize {
    unsafe { libc::pthread_self() as usize }
}

struct Report(c_int);
impl Report {
    fn open(watch: &Watch) -> Option<Self> {
        let flags = libc::O_CREAT | libc::O_WRONLY | libc::O_TRUNC | libc::O_CLOEXEC;
        let fd = unsafe { libc::open(watch.path.as_ptr(), flags, 0o600 as libc::c_uint) };
        (fd >= 0).then_some(Self(fd))
    }
    fn text(&self, mut bytes: &[u8]) {
        while !bytes.is_empty() {
            let count = unsafe { libc::write(self.0, bytes.as_ptr().cast(), bytes.len()) };
            if count <= 0 {
                return;
            }
            bytes = &bytes[count as usize..];
        }
    }
    fn number(&self, mut value: usize, base: usize) {
        let mut digits = [0; 20];
        let mut start = digits.len();
        loop {
            start -= 1;
            digits[start] = b"0123456789abcdef"[value % base];
            value /= base;
            if value == 0 {
                break;
            }
        }
        self.text(&digits[start..]);
    }
    fn line(&self, text: &str) {
        for part in text.split(['\n', '\r']) {
            self.text(part.as_bytes());
            self.text(b" ");
        }
        self.text(b"\n");
    }
    /// Four lines: kind, message, build and time. The stack follows, one frame per line.
    fn header(&self, watch: &Watch, kind: &str, message: &str) {
        self.line(kind);
        self.line(message);
        self.line(&watch.build);
        let now = unsafe { libc::time(ptr::null_mut()) };
        self.number(now.max(0) as usize, 10);
        self.text(b"\n");
    }
}
impl Drop for Report {
    fn drop(&mut self) {
        unsafe { libc::close(self.0) };
    }
}

pub fn watch(path: &str, build: &str) -> bool {
    let Ok(path) = CString::new(path) else {
        return false;
    };
    let mut previous: [libc::sigaction; SIGNALS.len()] = unsafe { mem::zeroed() };
    for (slot, (signal, _)) in previous.iter_mut().zip(SIGNALS) {
        unsafe { libc::sigaction(signal, ptr::null(), slot) };
    }
    let build = build.to_owned();
    if WATCH
        .set(Watch {
            path,
            build,
            previous,
        })
        .is_err()
    {
        return false;
    }
    let next = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        note(info);
        next(info);
    }));
    let mut action: libc::sigaction = unsafe { mem::zeroed() };
    action.sa_sigaction = on_signal as *const () as usize;
    action.sa_flags = libc::SA_SIGINFO | libc::SA_ONSTACK | libc::SA_NODEFER;
    for (signal, _) in SIGNALS {
        unsafe { libc::sigaction(signal, &action, ptr::null_mut()) };
    }
    true
}

/// Formatted messages can quote a client's project, so only literal ones are kept.
fn note(info: &PanicHookInfo) {
    let Some(place) = info.location() else {
        return;
    };
    // Rust raises a second panic, from core, when the first one cannot unwind.
    if place.file().ends_with("core/src/panicking.rs") && info.payload().is::<&'static str>() {
        return;
    }
    let file = place.file().rsplitn(4, '/').take(3).collect::<Vec<_>>();
    let file = file.into_iter().rev().collect::<Vec<_>>().join("/");
    let detail = info.payload().downcast_ref::<&'static str>();
    let text = format!("{} ({file}:{})", detail.unwrap_or(&"Panic"), place.line());
    if let Ok(mut panic) = PANIC.lock() {
        *panic = Some((thread(), text));
    }
}

/// The engine caught the panic, so a later crash has another cause.
pub fn recovered() {
    if let Ok(mut panic) = PANIC.lock() {
        *panic = None;
    }
}

/// Saves a failure that another language already described. Without a kind, the crash stays unreported.
#[cfg(any(not(target_os = "android"), test))]
pub fn record(kind: Option<&str>, message: &str, callers: &[usize]) {
    if RECORDER
        .compare_exchange(IDLE, thread(), SeqCst, SeqCst)
        .is_err()
    {
        return;
    }
    if let (Some(kind), Some(watch)) = (kind, WATCH.get()) {
        if let Some(report) = Report::open(watch) {
            report.header(watch, kind, message);
            unsafe { stack::write_callers(&report, callers) };
        }
    }
    RECORDER.store(DONE, SeqCst);
}

unsafe extern "C" fn on_signal(signal: c_int, info: *mut siginfo_t, context: *mut c_void) {
    let Some(watch) = WATCH.get() else {
        return;
    };
    let this = thread();
    match RECORDER.compare_exchange(IDLE, this, SeqCst, SeqCst) {
        Ok(_) => {
            save(watch, signal, context);
            RECORDER.store(DONE, SeqCst);
        }
        Err(other) if other != this => {
            for _ in 0..UNWIND_SECONDS * 100 {
                if RECORDER.load(SeqCst) == DONE {
                    break;
                }
                libc::usleep(10_000);
            }
        }
        Err(_) => {}
    }
    forward(watch, signal, info, context);
}

unsafe fn save(watch: &Watch, signal: c_int, context: *mut c_void) {
    let Some(report) = Report::open(watch) else {
        return;
    };
    let panic = PANIC.try_lock().ok();
    let panic = panic
        .as_ref()
        .and_then(|panic| panic.as_ref())
        .filter(|(owner, _)| signal == libc::SIGABRT && *owner == thread());
    let name = SIGNALS.iter().find(|(number, _)| *number == signal);
    match panic {
        Some((_, text)) => report.header(watch, "RustPanic", text),
        None => report.header(watch, name.map_or("Signal", |(_, name)| name), ""),
    }
    // Unwinding takes the loader's lock. If the crash happened while holding it, the alarm ends the wait.
    libc::signal(libc::SIGALRM, libc::SIG_DFL);
    libc::alarm(UNWIND_SECONDS);
    stack::write(&report, context);
    libc::alarm(0);
}

/// Hands the crash to the system's own handler, so Play Console and App Store Connect still receive it.
unsafe fn forward(watch: &Watch, signal: c_int, info: *mut siginfo_t, context: *mut c_void) {
    let Some(index) = SIGNALS.iter().position(|(number, _)| *number == signal) else {
        return;
    };
    let previous = &watch.previous[index];
    let handler = previous.sa_sigaction;
    if handler != libc::SIG_DFL && handler != libc::SIG_IGN {
        if previous.sa_flags & libc::SA_SIGINFO != 0 {
            let next: extern "C" fn(c_int, *mut siginfo_t, *mut c_void) = mem::transmute(handler);
            next(signal, info, context);
        } else {
            let next: extern "C" fn(c_int) = mem::transmute(handler);
            next(signal);
        }
        return;
    }
    libc::signal(signal, libc::SIG_DFL);
    // Returning repeats a memory fault in its original place. Other signals would not come back.
    let repeats = [libc::SIGSEGV, libc::SIGBUS, libc::SIGILL].contains(&signal)
        && (1..0x10000).contains(&(*info).si_code);
    if !repeats {
        libc::raise(signal);
    }
}
