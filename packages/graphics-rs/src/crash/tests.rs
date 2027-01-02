use super::{record, recovered, watch};
use std::{env, fs, hint::black_box, os::unix::process::ExitStatusExt, process::Command};

#[inline(never)]
extern "C" fn cannot_unwind() {
    let client = black_box("Ana Ruiz");
    if !client.is_empty() {
        panic!("{client} is not a number");
    }
}
#[inline(never)]
fn write_to(address: usize) {
    unsafe { black_box(address as *mut u8).write_volatile(1) };
}

/// Runs in its own process, started by the tests below.
#[test]
fn child() {
    let Ok(cause) = env::var("INKFORM_CRASH") else {
        return;
    };
    assert!(watch(&env::var("INKFORM_CRASH_FILE").unwrap(), "0.1.0 (7)"));
    match cause.as_str() {
        "memory" => write_to(black_box(16)),
        "abort" => std::process::abort(),
        "panic" => cannot_unwind(),
        "recovered" => {
            let _ = std::panic::catch_unwind(|| panic!("handled"));
            recovered();
            std::process::abort();
        }
        "threads" => {
            let all = [0; 8].map(|_| std::thread::spawn(|| write_to(black_box(16))));
            all.into_iter().for_each(|one| drop(one.join()));
        }
        "described" => {
            record(
                Some("NSRangeException"),
                "index 5\nof 3",
                &[child as *const () as usize + 1],
            );
            std::process::abort();
        }
        "ignored" => {
            record(None, "", &[]);
            std::process::abort();
        }
        _ => unreachable!(),
    }
}

fn crash(cause: &str) -> (Option<i32>, Option<Vec<String>>) {
    let file = env::temp_dir().join(format!("inkform-{}-{cause}", std::process::id()));
    let output = Command::new(env::current_exe().unwrap())
        .args(["--exact", "crash::tests::child", "--nocapture"])
        .env("INKFORM_CRASH", cause)
        .env("INKFORM_CRASH_FILE", &file)
        .output()
        .unwrap();
    let saved = fs::read_to_string(&file).ok();
    let _ = fs::remove_file(&file);
    let lines = saved.map(|text| text.lines().map(|line| line.trim_end().into()).collect());
    (output.status.signal(), lines)
}

#[test]
fn memory_faults_keep_their_signal_and_leave_a_stack() {
    let (signal, lines) = crash("memory");
    let lines = lines.unwrap();
    assert!([libc::SIGSEGV, libc::SIGBUS].contains(&signal.unwrap()));
    assert!(["SIGSEGV", "SIGBUS"].contains(&lines[0].as_str()));
    assert_eq!(lines[2], "0.1.0 (7)");
    assert!(lines[3].parse::<u64>().unwrap() > 1_700_000_000);
    assert!(lines[4].starts_with("at inkform-"), "{lines:?}");
    assert!(lines.len() > 8, "{lines:?}");
}

#[test]
fn aborts_leave_a_stack() {
    let (signal, lines) = crash("abort");
    assert_eq!(signal, Some(libc::SIGABRT));
    let lines = lines.unwrap();
    assert_eq!(lines[0], "SIGABRT");
    assert!(lines.len() > 8, "{lines:?}");
}

#[test]
fn panics_name_their_place_without_the_values_they_format() {
    let (signal, lines) = crash("panic");
    let lines = lines.unwrap();
    assert_eq!(signal, Some(libc::SIGABRT));
    assert_eq!(lines[0], "RustPanic");
    assert!(
        lines[1].starts_with("Panic (src/crash/tests.rs:"),
        "{lines:?}"
    );
    assert!(!lines.join("").contains("Ana"));
}

#[test]
fn a_recovered_panic_is_not_blamed_for_a_later_crash() {
    assert_eq!(crash("recovered").1.unwrap()[0], "SIGABRT");
}

#[test]
fn threads_that_fail_together_leave_one_complete_report() {
    let (signal, lines) = crash("threads");
    assert!(signal.is_some());
    let lines = lines.unwrap();
    assert!(lines[4].starts_with("at inkform-"), "{lines:?}");
    assert!(lines[5..].iter().all(|line| line.starts_with("at ")));
}

#[test]
fn a_described_failure_is_not_replaced_by_its_abort() {
    let (signal, lines) = crash("described");
    let lines = lines.unwrap();
    assert_eq!(signal, Some(libc::SIGABRT));
    assert_eq!(lines[..2], ["NSRangeException", "index 5 of 3"]);
    assert!(lines[4].starts_with("at inkform-"), "{lines:?}");
    assert_eq!(lines.len(), 5);
    assert_eq!(crash("ignored").1, None);
}
