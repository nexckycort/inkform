use super::Report;
use libc::{c_void, Dl_info};
use std::{ffi::CStr, mem};

const FRAMES: usize = 48;

/// The instruction that failed and the frame that called it. Zero when unknown.
struct Fault {
    pc: usize,
    caller: usize,
    #[cfg(target_vendor = "apple")]
    frame: usize,
}

#[cfg(all(not(target_vendor = "apple"), target_arch = "aarch64"))]
unsafe fn fault(context: *mut c_void) -> Fault {
    let machine = &(*context.cast::<libc::ucontext_t>()).uc_mcontext;
    Fault {
        pc: machine.pc as usize,
        caller: machine.regs[30] as usize,
    }
}
#[cfg(all(not(target_vendor = "apple"), target_arch = "x86_64"))]
unsafe fn fault(context: *mut c_void) -> Fault {
    let machine = &(*context.cast::<libc::ucontext_t>()).uc_mcontext;
    Fault {
        pc: machine.gregs[libc::REG_RIP as usize] as usize,
        caller: 0,
    }
}
#[cfg(all(target_vendor = "apple", target_arch = "aarch64"))]
unsafe fn fault(context: *mut c_void) -> Fault {
    let state = &(*(*context.cast::<libc::ucontext_t>()).uc_mcontext).__ss;
    Fault {
        pc: state.__pc as usize,
        caller: state.__lr as usize,
        frame: state.__fp as usize,
    }
}
#[cfg(all(target_vendor = "apple", target_arch = "x86_64"))]
unsafe fn fault(context: *mut c_void) -> Fault {
    let state = &(*(*context.cast::<libc::ucontext_t>()).uc_mcontext).__ss;
    Fault {
        pc: state.__rip as usize,
        caller: 0,
        frame: state.__rbp as usize,
    }
}

pub unsafe fn write(report: &Report, context: *mut c_void) {
    let fault = fault(context);
    line(report, fault.pc);
    let mut trace = [0; FRAMES];
    let count = callers(&fault, &mut trace);
    if count == 0 && fault.caller != 0 {
        line(report, fault.caller - 1);
    }
    write_callers(report, &trace[..count]);
}

/// Return addresses point after the call, which can already be another line or function.
pub unsafe fn write_callers(report: &Report, callers: &[usize]) {
    for address in callers {
        line(report, address.saturating_sub(1));
    }
}

/// Apple platforms always keep frame pointers. Reads go through the kernel because the stack may be damaged.
#[cfg(target_vendor = "apple")]
unsafe fn callers(fault: &Fault, trace: &mut [usize]) -> usize {
    extern "C" {
        static mach_task_self_: u32;
        fn vm_read_overwrite(
            task: u32,
            address: usize,
            size: usize,
            data: usize,
            read: *mut usize,
        ) -> i32;
    }
    let mut count = 0;
    let mut frame = fault.frame;
    // A function that calls nothing else may not have saved its caller yet.
    let mut pending = fault.caller;
    while count < trace.len() && frame != 0 && frame % 8 == 0 {
        let mut saved = [0usize; 2];
        let mut read = 0;
        let failed = vm_read_overwrite(
            mach_task_self_,
            frame,
            mem::size_of_val(&saved),
            saved.as_mut_ptr() as usize,
            &mut read,
        );
        let [next, caller] = saved;
        if failed != 0 || caller == 0 {
            break;
        }
        if pending != 0 && pending != caller {
            trace[count] = pending;
            count += 1;
            if count == trace.len() {
                break;
            }
        }
        pending = 0;
        trace[count] = caller;
        count += 1;
        if next <= frame {
            break;
        }
        frame = next;
    }
    count
}

#[cfg(not(target_vendor = "apple"))]
unsafe fn callers(fault: &Fault, trace: &mut [usize]) -> usize {
    struct Walk<'a> {
        pc: usize,
        found: bool,
        count: usize,
        trace: &'a mut [usize],
    }
    extern "C" {
        fn _Unwind_Backtrace(
            step: extern "C" fn(*mut c_void, *mut c_void) -> i32,
            walk: *mut c_void,
        ) -> i32;
        fn _Unwind_GetIP(frame: *mut c_void) -> usize;
    }
    /// The first frames belong to the handler. The useful ones come after the failed instruction.
    extern "C" fn step(frame: *mut c_void, walk: *mut c_void) -> i32 {
        const CONTINUE: i32 = 0;
        const STOP: i32 = 5;
        let walk = unsafe { &mut *walk.cast::<Walk>() };
        let address = unsafe { _Unwind_GetIP(frame) };
        if !walk.found {
            walk.found = address == walk.pc;
            return CONTINUE;
        }
        if address == 0 || walk.count == walk.trace.len() {
            return STOP;
        }
        walk.trace[walk.count] = address;
        walk.count += 1;
        CONTINUE
    }
    let mut walk = Walk {
        pc: fault.pc,
        found: false,
        count: 0,
        trace,
    };
    _Unwind_Backtrace(step, (&raw mut walk).cast());
    walk.count
}

/// `at library+0x1f0 (symbol+0x8)`. Offsets can be resolved later against the symbols of the same build.
unsafe fn line(report: &Report, address: usize) {
    let mut found: Dl_info = mem::zeroed();
    report.text(b"at ");
    if libc::dladdr(address as *const c_void, &mut found) == 0 || found.dli_fname.is_null() {
        report.text(b"0x");
        report.number(address, 16);
        report.text(b"\n");
        return;
    }
    let path = CStr::from_ptr(found.dli_fname).to_bytes();
    let start = path.iter().rposition(|byte| *byte == b'/');
    report.text(&path[start.map_or(0, |slash| slash + 1)..]);
    report.text(b"+0x");
    report.number(address - found.dli_fbase as usize, 16);
    if !found.dli_sname.is_null() {
        report.text(b" (");
        report.text(CStr::from_ptr(found.dli_sname).to_bytes());
        report.text(b"+0x");
        report.number(address - found.dli_saddr as usize, 16);
        report.text(b")");
    }
    report.text(b"\n");
}
