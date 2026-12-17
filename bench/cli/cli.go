package main
import ("os";"io";"fmt";"bytes";"unicode/utf8")
func main(){
 d,err:=io.ReadAll(os.Stdin);if err!=nil{panic(err)}
 count:=func(b byte)int{return bytes.Count(d,[]byte{b})}
 var x,y,z int
 switch os.Args[1]{
 case "summary":
  prev:=true
  for _,v:=range d{sep:=v==32||(v>=9&&v<=13);if prev&&!sep{x++};prev=sep}
  y=utf8.RuneCount(d);z=count(10)
 case "binary":x=count(0);y=count(127);z=count(255)
 default:x=count(10);y=count(9);z=count(33)
 }
 fmt.Printf("%d\n%d\n%d\n%d\n",x,y,z,len(d))
}
