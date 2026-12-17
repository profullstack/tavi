use std::io::{self,Read};
fn main(){
    let mut d=Vec::new();
    io::stdin().read_to_end(&mut d).unwrap();
    let count=|t:u8| d.iter().filter(|&&b|b==t).count();
    let (x,y,z)=match std::env::args().nth(1).unwrap().as_str(){
        "summary"=>{
            let s=std::str::from_utf8(&d).unwrap();
            (s.split_ascii_whitespace().count(),s.chars().count(),count(10))
        },
        "binary"=>(count(0),count(127),count(255)),
        _=>(count(10),count(9),count(33)),
    };
    println!("{}\n{}\n{}\n{}",x,y,z,d.len());
}
