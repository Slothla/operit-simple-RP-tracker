// File adapters for Operit's JS runtime (no DOM, Node, or DecompressionStream).
const Files07 = (() => {
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const limit = 6 * 1024 * 1024, fieldLimit = 256 * 1024;
  function expect(ok, msg) { if (!ok) throw Error(msg || "ZIP 数据不完整或损坏。"); }
  function decode64(text) {
    expect(typeof text === "string" && text.length <= limit * 4/3 + 4, "读取失败或文件过大。");
    text = text.replace(/=+$/, "");
    const out = new Uint8Array(Math.floor(text.length*6/8));
    let n=0,v=0,i=0;
    for (const c of text) {
      const code=B64.indexOf(c);
      expect(code>=0, "文件编码错误。");
      v=(v<<6)|code; n+=6;
      if(n>=8){ n-=8; out[i++]=v>>>n; }
    }
    return out;
  }
  function encode64(a) {
    let v=0,n=0,out="";
    for(const byte of a){
      v=(v<<8)|byte; n+=8;
      while(n>=6){ n-=6; out+=B64[(v>>>n)&63]; }
    }
    if(n)out+=B64[(v<<(6-n))&63];
    return out+"=".repeat((4-out.length%4)%4);
  }
  function encode(s, charset) {
    if(charset==="le" || charset==="be"){
      const b=new Uint8Array(2*s.length), view=new DataView(b.buffer);
      for(let i=0;i<s.length;i++)view.setUint16(i*2,s.charCodeAt(i),charset==="le");
      return b;
    }
    const a=encodeURIComponent(s).replace(/%([0-9A-F]{2})/g,(_,v)=>String.fromCharCode(parseInt(v,16)));
    return Uint8Array.from(a,c=>c.charCodeAt(0));
  }
  function decode(a) {
    const view=new DataView(a.buffer,a.byteOffset,a.byteLength);
    const bom=a.length>1?view.getUint16(0):0;
    if(bom===0xfffe||bom===0xfeff) {
      expect(a.length%2===0,"UTF-16 文件不完整。");
      let text="";
      for(let i=0;i<a.length;i+=2)text+=String.fromCharCode(view.getUint16(i,bom===0xfffe));
      return {text,charset:bom===0xfffe?"le":"be"};
    }
    let escaped="";
    for(const b of a)escaped+=b>127||b===37?"%"+b.toString(16):String.fromCharCode(b);
    try {return {text:decodeURIComponent(escaped),charset:"utf8"}}
    catch {throw Error("请提供 UTF-8 文件，或带 BOM 的 UTF-16 文件。")}
  }

  // RFC 1951. Decode a single selected entry into an exactly sized, bounded buffer.
  function inflate(data,size) {
    const out=new Uint8Array(size);
    let pos=0,used=0;
    function bits(n) {
      expect(pos+n<=data.length*8);
      const j=pos>>>3, s=pos&7;
      pos+=n;
      return ((data[j]|(data[j+1]<<8)|(data[j+2]<<16))>>>s)&((1<<n)-1);
    }
    function tree(lengths) {
      const codes=Array.from({length:16},()=>new Map());
      let code=0;
      for(let width=1;width<=15;width++){
        code*=2;
        lengths.forEach((v,i)=>{if(v===width)codes[width].set(code++,i)});
        expect(code<=1<<width);
      }
      return ()=>{
        let key=0;
        for(let i=1;i<=15;i++){
          key=key*2+bits(1);
          if(codes[i].has(key))return codes[i].get(key);
        }
        throw Error("无效的 ZIP 压缩码。");
      };
    }
    let final=0, blocks=0;
    do{
      expect(++blocks<=4096);
      final=bits(1);
      const method=bits(2);
      if(method===0){
        pos=(pos+7)&~7;
        const length=bits(16);
        expect((length^bits(16))===65535&&used+length<=size);
        for(let i=0;i<length;i++)out[used++]=bits(8);
        continue;
      }
      let literal,distance;
      if(method===1){
        literal=tree(Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8));
        distance=tree(Array(32).fill(5));
      }else{
        expect(method===2);
        const nl=bits(5)+257,nd=bits(5)+1,nc=bits(4)+4;
        expect(nl<=286);
        const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],widths=Array(19).fill(0);
        for(let i=0;i<nc;i++)widths[order[i]]=bits(3);
        const next=tree(widths), lens=[];
        while(lens.length<nl+nd){
          const c=next();
          if(c<16)lens.push(c);
          else{
            expect(c!==16||lens.length>0);
            const count=c===16?bits(2)+3:c===17?bits(3)+3:bits(7)+11;
            lens.push(...Array(count).fill(c===16?lens[lens.length-1]:0));
          }
        }
        expect(lens.length===nl+nd&&lens[256]);
        literal=tree(lens.slice(0,nl));distance=tree(lens.slice(nl));
      }
      for(;;){
        const c=literal();
        if(c===256)break;
        if(c<256){expect(used<size);out[used++]=c;continue}
        expect(c<=285);
        const k=c-257,e=(k>>2)-1;
        const length=k<8?k+3:k===28?258:((4+(k&3))<<e)+3+bits(e);
        const d=distance(),de=(d>>1)-1;
        expect(d<30);
        const back=d<4?d+1:((2+(d&1))<<de)+1+bits(de);
        expect(back<=used&&used+length<=size);
        for(let i=0;i<length;i++){out[used]=out[used-back];used++}
      }
    }while(!final);
    expect(used===size && Math.ceil(pos/8)===data.length);
    return out;
  }
  function crc32(a){
    let v=-1;
    for(const byte of a){
      v^=byte;
      for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);
    }
    return (v^-1)>>>0;
  }
  // Directory layout and checks adapted from SlothTale 02863_od_import.js (MIT).
  // Do not unpack unrelated entries or use member names as filesystem paths.
  function extract(a){
    const view=new DataView(a.buffer,a.byteOffset,a.byteLength);
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    let end=a.length-22;
    while(end>=Math.max(0,a.length-65557)&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==a.length))end--;
    expect(end>=Math.max(0,a.length-65557));
    const count=u16(end+10),start=u32(end+16),stop=start+u32(end+12);
    expect(!u16(end+4)&&!u16(end+6)&&u16(end+8)===count&&count<=512&&stop<=end,"请选择普通 ZIP 或直接选择 07 文件。");
    let p=start;
    const matches=[];
    for(let i=0;i<count;i++){
      expect(p+46<=stop&&u32(p)===0x02014b50);
      const n=u16(p+28), next=p+46+n+u16(p+30)+u16(p+32);
      expect(n<=2048&&next<=stop);
      const bytes=a.subarray(p+46,p+46+n),name=decode(bytes).text;
      const leaf=name.split(/[\\/]/).pop();
      if(!name.startsWith('__MACOSX/')&&!leaf.startsWith('.')&&
          /\.(txt|json)$/i.test(leaf)&&/(^|[_\s.()\[\]-])(07|trackers?)(?=[_\s.()\[\]-])/i.test(leaf)){
        matches.push({name,bytes,flags:u16(p+8),type:u16(p+10),crc:u32(p+16),packed:u32(p+20),size:u32(p+24),off:u32(p+42)});
      }
      p=next;
    }
    expect(p===stop);
    expect(matches.length===1,matches.length?"发现多份 07，请单独选择其中一份。":"包里没有 07 文件。酒馆世界书和脚本不能当作 07。");
    const {name,bytes,flags,type,crc,packed,size,off}=matches[0];
    expect(!(flags&65)&&[0,8].includes(type)&&size<=fieldLimit&&packed<=limit,"07 加密、过大或压缩格式不支持。请单独导入。");
    expect(off+30<=start&&u32(off)===0x04034b50&&u16(off+6)===flags&&u16(off+8)===type);
    const at=off+30+u16(off+26)+u16(off+28);
    expect(at+packed<=start&&u16(off+26)===bytes.length&&bytes.every((x,i)=>x===a[off+30+i]));
    const data=a.subarray(at,at+packed),raw=type===8?inflate(data,size):data;
    expect(raw.length===size&&crc32(raw)===crc,"07 校验不通过，请重新下载原包。");
    return {...decode(raw),name};
  }
  function unpack(a,name) {
    expect(a.length<=limit,"文件超过 6 MiB，请单独打开 07。");
    if(/\.zip$/i.test(name)||(a[0]===80&&a[1]===75))return extract(a);
    return {...decode(a),name};
  }
  return {unpack,encode,encode64,decode64,limit,fieldLimit,inflate};
})();
