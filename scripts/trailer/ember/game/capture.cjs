const {chromium}=require('playwright-core')
const fs=require('node:fs')
const draft=process.argv[2]==='proof'
const width=Number(process.env.WIDTH || (draft?960:3840))
const dir=(process.env.WORK || '/tmp/ember')+'/'+(draft?'proof':'game')
fs.mkdirSync(dir,{recursive:true})
const segments={
 1:[[9,12],[28,28.5]],2:[[13.5,14.75]],3:[[16,17.75],[29,29.5]],
 4:[[12,13.5],[28.5,29]],5:[[29.5,30]],6:[[22,23.5],[30,30.5]],
 7:[[0,4],[30.5,36.5]]}
async function main(){
 const b=await chromium.launch({channel:'chrome',args:['--enable-gpu','--use-angle=metal','--disable-background-timer-throttling']})
 try{
 for(const l of process.argv.slice(3).length?process.argv.slice(3):[7,1,3,2,6,4,5]){
 const p=await b.newPage({viewport:{width,height:width*7/16}})
 p.on('pageerror',e=>console.log('page error',e.message.slice(0,600)))
 p.on('console',m=>{if(m.type()==='error') console.log('ERROR',m.text().slice(0,500))})
 // Expose the existing vehicle lights solely in the isolated filming session.
 await p.route('**/src/components/GameCar.jsx*',async route=>{
  const r=await route.fetch()
  const source=(await r.text()).replace('if (frozen ||','window.lamps = lights; if (frozen ||')
  await route.fulfill({response:r,body:source})
 })
 await p.goto('http://127.0.0.1:5292/scripts/trailer/ember/game/index.html?level='+l)
 await p.waitForFunction(()=>typeof window.frame==='function',null,{timeout:22000})
 const ranges=segments[l],start=ranges[0][0]
 for(let j=0;j<5;j++)await p.evaluate(t=>window.frame(t,false),start)
 await p.waitForTimeout(200)
 console.log('Level',l,'ready',await p.evaluate(()=>[!!window.lamps,document.querySelector('canvas').width]))
 let n=0,at=Date.now()
 for(const [a,z] of ranges){
 for(let i=a*24;i<z*24;i++){
   if(draft&&i%6!==0&&i!==z*24-1)continue
   if(process.env.FROM&&i<Number(process.env.FROM))continue
   if(process.env.TO&&i>=Number(process.env.TO))continue
   const data=await p.evaluate(t=>window.frame(t),i/24)
   fs.writeFileSync(dir+'/'+String(i).padStart(4,'0')+'.jpg',Buffer.from(data,'base64'))
   if(++n%24===0)console.log(i,((Date.now()-at)/n).toFixed(),'ms/frame')
 }}
 console.log('done',l,n,Date.now()-at)
 await p.close()
 }
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
