public class Main {
  public static void main(String[] args) throws Exception{
    byte[] d=System.in.readAllBytes();
    int x=0,y=0,z=0;
    if(args[0].equals("summary")){
      boolean prev=true;
      for(byte q:d){
        int v=q&255;boolean sep=v==32||(v>=9&&v<=13);
        if(prev&&!sep)x++;prev=sep;
        if((v&192)!=128)y++;
        if(v==10)z++;
      }
    }else{
      boolean bin=args[0].equals("binary");
      for(byte q:d){
        int v=q&255;
        if(v==(bin?0:10))x++;
        if(v==(bin?127:9))y++;
        if(v==(bin?255:33))z++;
      }
    }
    System.out.println(x+"\n"+y+"\n"+z+"\n"+d.length);
  }
}
