using System;
using System.Diagnostics;
using System.IO;
var data = File.ReadAllBytes(args[0]);
for(int j=0;j<14;j++){
    var start=Stopwatch.GetTimestamp();
    int result=0;
    if(args[1]=="words"){
        bool prev=true;
        foreach(byte c in data){
            bool sep=c==32 || (c>=9 && c<=13);
            result+=(prev & !sep)?1:0;
            prev=sep;
        }
    }else result=data.AsSpan().Count((byte)10);
    var end=Stopwatch.GetTimestamp();
    Console.WriteLine($"{result} {(end-start)*1000000000L/Stopwatch.Frequency}");
}
