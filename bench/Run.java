import java.nio.file.*;
class Run {
    public static void main(String[] args) throws Exception {
        byte[] data=Files.readAllBytes(Path.of(args[0]));
        boolean words=args[1].equals("words");
        for(int j=0;j<14;j++){
            long start=System.nanoTime();
            int result=0;
            if(words){
                boolean prev=true;
                for(byte b:data){
                    boolean sep=b==32 || (b>=9 && b<=13);
                    result+=(prev & !sep)?1:0;
                    prev=sep;
                }
            }else for(byte b:data)result+=b==10?1:0;
            long elapsed=System.nanoTime()-start;
            System.out.println(result+" "+elapsed);
        }
    }
}
