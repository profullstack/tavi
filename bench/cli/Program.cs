using System;
using System.IO;
using var data = new MemoryStream();
Console.OpenStandardInput().CopyTo(data);
var s=data.GetBuffer().AsSpan(0,(int)data.Length);
int x=0,y=0,z=0;
if(args[0]=="summary"){
  bool prev=true;
  foreach(byte v in s){
    bool sep=v==32||(v>=9&&v<=13);
    if(prev&&!sep)x++;
    prev=sep;
    if((v&192)!=128)y++;
  }
  z=s.Count((byte)10);
}else{
  bool bin=args[0]=="binary";
  x=s.Count((byte)(bin?0:10));y=s.Count((byte)(bin?127:9));z=s.Count((byte)(bin?255:33));
}
Console.WriteLine($"{x}\n{y}\n{z}\n{s.Length}");
