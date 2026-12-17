use std::{env,fs,hint::black_box,time::Instant};
fn main(){
    let b=fs::read(env::args().nth(1).unwrap()).unwrap();
    let words=env::args().nth(2).unwrap()=="words";
    for _ in 0..14 {
        let p=black_box(&b);
        let start=Instant::now();
        let r=if words {
            let mut prev=true;
            let mut sum=0usize;
            for &c in p {
                let sep=c==32 || (9..=13).contains(&c);
                sum+=(prev & !sep) as usize;
                prev=sep;
            }
            sum
        } else {p.iter().filter(|&&c|c==10).count()};
        println!("{} {}",black_box(r),start.elapsed().as_nanos());
    }
}
