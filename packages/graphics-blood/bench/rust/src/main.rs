//! Runs a job file through the app's Rust engine, over the same C functions iOS uses.
use std::{
    ffi::{c_char, CStr, CString},
    fs,
    sync::Arc,
    time::Instant,
};

use rten::{Model, RunOptions, ThreadPool, Value};
use rten_tensor::{prelude::*, Tensor};

extern crate inkform;

extern "C" {
    fn ink_command(root: *const c_char, req: *const c_char) -> *mut c_char;
    fn ink_free(ptr: *mut c_char);
    fn ink_draw(root: *const c_char, req: *const c_char, ptr: *mut u8, len: usize) -> bool;
}

struct Job {
    size: Option<usize>,
    request: CString,
}

fn run(root: &CStr, job: &Job, pixels: &mut Vec<u8>) -> String {
    if let Some(size) = job.size {
        pixels.resize(size, 0);
        let ok = unsafe { ink_draw(root.as_ptr(), job.request.as_ptr(), pixels.as_mut_ptr(), size) };
        return ok.to_string();
    }
    unsafe {
        let out = ink_command(root.as_ptr(), job.request.as_ptr());
        let text = CStr::from_ptr(out).to_string_lossy().into_owned();
        ink_free(out);
        text
    }
}

/// Times one network alone, with the three threads the app uses, and writes its raw output.
fn net(args: &[String]) {
    let bytes: &'static [u8] = fs::read(&args[1]).unwrap().leak();
    let shape: Vec<usize> = args[2].split(',').map(|n| n.parse().unwrap()).collect();
    let data: Vec<f32> = fs::read(&args[3])
        .unwrap()
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
        .collect();
    let threads = Arc::new(ThreadPool::with_num_threads(3));
    let mut last = Vec::new();
    for _ in 0..args[4].parse::<usize>().unwrap() {
        let start = Instant::now();
        let model = Model::load_static_slice(bytes).unwrap();
        let loaded = Instant::now();
        let input = Value::from_shape(shape.as_slice(), data.clone()).unwrap();
        let options = RunOptions::default().with_thread_pool(Some(threads.clone()));
        let output = model.run_one(input.into(), Some(options)).unwrap();
        let output: Tensor<f32> = output.try_into().unwrap();
        println!(
            "load {} run {}",
            (loaded - start).as_nanos(),
            loaded.elapsed().as_nanos()
        );
        last = output.iter().flat_map(|v| v.to_le_bytes()).collect();
    }
    fs::write(&args[5], last).unwrap();
}

fn peak() -> u64 {
    let status = fs::read_to_string("/proc/self/status").unwrap_or_default();
    let line = status.lines().find(|l| l.starts_with("VmHWM"));
    let kib: u64 = line.unwrap_or("0 0").split_whitespace().nth(1).unwrap().parse().unwrap();
    kib * 1024
}

fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args[0] == "net" {
        net(&args);
        println!("rss {}", peak());
        return;
    }
    let root = CString::new(args[1].as_str()).unwrap();
    let text = fs::read_to_string(&args[2]).unwrap();
    let jobs: Vec<_> = text
        .lines()
        .filter_map(|line| {
            let mut parts = line.splitn(4, '\t');
            let draw = parts.next()? == "draw";
            let (w, h): (usize, usize) = (parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
            Some(Job {
                size: draw.then_some(w * h * 4),
                request: CString::new(parts.next()?).ok()?,
            })
        })
        .collect();
    let mut pixels = Vec::new();
    if args[0] == "run" {
        for (i, job) in jobs.iter().enumerate() {
            let answer = run(&root, job, &mut pixels);
            fs::write(format!("{}/{i}.json", args[3]), answer).unwrap();
            if job.size.is_some() {
                fs::write(format!("{}/{i}.raw", args[3]), &pixels).unwrap();
            }
        }
        return;
    }
    for r in 0..args[3].parse::<usize>().unwrap() {
        for (i, job) in jobs.iter().enumerate() {
            let start = Instant::now();
            std::hint::black_box(run(&root, job, &mut pixels));
            println!("{r} {i} {}", start.elapsed().as_nanos());
        }
    }
    println!("rss {}", peak());
}
