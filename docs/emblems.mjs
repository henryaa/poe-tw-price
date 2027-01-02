// Vector scenes contain only local geometry. No item data or remote resources.
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const line=(d,s,w=1)=>'<path d="'+d+'" stroke="'+s+'" stroke-width="'+w+'" fill="none"/>'
const shape=(d,c)=>'<path d="'+d+'" fill="'+c+'"/>'
const glow=(id,c)=>'<radialGradient id="'+id+'"><stop stop-color="'+c+'" stop-opacity=".8"/><stop offset="1" stop-color="'+c+'" stop-opacity="0"/></radialGradient>'
const grad=(id,a,b)=>'<linearGradient id="'+id+'" x2="0" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>'
const stars=(n,c)=>repeat(n,i=>{
 const x=(i*73+13)%460,y=(i*i*97+23*i+13)%217
 return '<circle cx="'+x+'" cy="'+y+'" r="'+(i%7?0.7:1.6)+'" fill="'+c+'" opacity="'+(i%8+2)/11+'"/>'
})
const orbit=()=>`<defs>${glow('orbHalo','#3876ec')}${grad('orbPrism','#e8ffff','#3cbdf9')}${grad('orbShade','#8c8bff','#15266e')}</defs>
<ellipse cx="230" cy="118" rx="210" ry="116" fill="url(#orbHalo)" opacity=".55"/>
${stars(98,'#adcdff')}
<g transform="translate(230 118)">
 ${line('M-215 0H215M0 -118V118','#669dff52')}
 <g class="dial">
 ${repeat(72,i=>'<path transform="rotate('+i*5+')" d="M0 -99v'+(i%6?4:10)+'" stroke="'+(i%6?'#589fee88':'#b1eaff')+'"/>')}
 <circle r="108" stroke="#7dacfc60"/><circle r="82" stroke="#76e5ff70" stroke-dasharray="70 5 4 7"/>
 ${repeat(4,i=>'<path transform="rotate('+i*90+')" d="M0 -114l4 6-4 6-4-6Z" fill="#b4efff"/>')}
 </g>
 <g transform="rotate(-18)"><ellipse rx="190" ry="47" stroke="#90efff99"/><ellipse rx="171" ry="43" stroke="#6699ff"/>
 <ellipse class="comet" rx="190" ry="47" stroke="#f3ffff" stroke-dasharray="26 785" stroke-width="2.5"/>
 <circle cx="-151" cy="-28" r="5" fill="#96faff"/><circle cx="182" cy="14" r="3" fill="#d0efff"/></g>
 <ellipse rx="144" ry="36" transform="rotate(30)" stroke="#b9a7ff99"/>
 <circle r="64" fill="#0c1b3ed1" stroke="#99c8ff"/>
 <g class="prism">
 ${shape('M0 -57L-38 1 0 57 38 1Z','url(#orbShade)')}
 ${shape('M0 -57L-10 -4 -38 1Z','url(#orbPrism)')}${shape('M0 -57L16 4 -10 -4Z','#77e6ff')}
 ${shape('M0 -57L38 1 16 4Z','#4585ee')}${shape('M-10 -4L0 57 16 4Z','url(#orbPrism)')}
 ${shape('M-38 1L-10 -4 0 57Z','#2362bb')}
 ${line('M0 -57L-38 1 0 57 38 1ZM0 -57L-10 -4 0 57M-38 1L-10 -4 16 4 38 1','#d2f9ff',1.3)}
 </g>
</g>`
const tide=()=>`<defs>${grad('tideDisc','#fff1be','#ff9479')}${glow('tideMist','#36c9bc')}${grad('tideCliff','#348e89','#123337')}</defs>
<ellipse cx="230" cy="119" rx="224" ry="118" fill="url(#tideMist)" opacity=".4"/>
<circle cx="230" cy="105" r="97" stroke="#7be6cb59"/>
<circle cx="230" cy="105" r="84" stroke="#efd79673" stroke-dasharray="61 5 3 7"/>
<circle class="sun" cx="230" cy="100" r="57" fill="url(#tideDisc)"/>
${line('M80 70h117m65 8h112M149 61h33m110 22h58M40 109h110m170-7h110','#ffedbf88')}
${shape('M20 147L86 117 96 121 140 89 149 98 162 91 183 108 194 103 247 150 282 118 298 124 345 83 361 96 376 92 410 136 447 150Z','url(#tideCliff)')}
${shape('M52 144L135 110 151 125 176 118 222 154 304 130 323 106 330 111 361 96 350 123 384 111 438 153Z','#083b42')}
${line('M80 120L140 89 123 113 151 95M289 131L345 83 331 110 361 96','#95e7c8')}
${shape('M0 157L40 149 78 129 86 133 97 125 111 144 157 141 188 166H330L356 136 367 140 385 120 409 141 436 139 460 162 390 177 276 187 93 177Z','#082a30')}
<g class="ripples">${repeat(22,i=>line('M'+(230-(21-i)*8+(i*17)%27)+' '+(150+i*3.5)+'h'+((21-i)*14+14),i%3?'#6aece052':'#91ead5aa'))}</g>
${repeat(13,i=>line('M'+(214+(i*11)%17)+' '+(148+i*4.8)+'h'+(37-i*2),'#ffe7b6',1.5))}
${shape('M119 162h68l-10 6h-47ZM154 107v52h-26q23-19 26-52ZM157 117l17 39h-17Z','#ffe1a9')}
<g class="gulls">${line('M246 65q8-2 13 6 7-8 15-7M262 56q5-1 8 4 3-5 9-4M228 77q5 0 8 5 3-6 8-6','#153f41',1.8)}</g>`
const ember=()=>`<defs>${glow('forgeHalo','#e54430')}${grad('hotBlade','#fff4bb','#ff5834')}${grad('ash','#ff864b','#83241e')}</defs>
<ellipse cx="230" cy="116" rx="215" ry="122" fill="url(#forgeHalo)" opacity=".68"/>
<g transform="translate(230 114)">
 <circle r="89" stroke="#fc8866aa" stroke-width="1.5"/>
 <circle r="83" stroke="#ff976766" stroke-width="5" stroke-dasharray="1 6"/>
 ${repeat(3,i=>line('M-'+(181-i*20)+' -58L-'+(116-i*20)+' 30H'+(116-i*20)+'L'+(181-i*20)+' -58','#eb734748'))}
 ${repeat(2,i=>'<g transform="scale('+(i?-1:1)+' 1)">'+
  shape('M-6 73L-108 13 -157 -64 -81 -27 -68 -49 -49 2 -16 26Z','url(#ash)')+
  shape('M-16 39L-99 -17 -157 -64 -90 -2 -149 -23 -97 30 -39 54 -66 53 -12 77Z','#692020')+
  line('M-18 57L-102 13 -148 -55M-21 34L-85 -12 -95 -32M-57 9L-68 -49','#ffb469',1.6)+'</g>')}
 ${shape('M0 -108L9 -96 4 -86 6 -58 46 -64 33 -49 13 -43 13 65 0 101 -13 65 -13 -43 -33 -49 -46 -64 -6 -58 -4 -86 -9 -96Z','#301723')}
 ${line('M0 -108L9 -96 4 -86 6 -58 46 -64 33 -49 13 -43 13 65 0 101 -13 65 -13 -43 -33 -49 -46 -64 -6 -58 -4 -86 -9 -96Z','#ffcb80',2)}
 ${shape('M-10 -39L0 -31 10 -39 10 65 0 96 -10 65Z','url(#hotBlade)')}${shape('M0 -31L10 -39 10 65 0 96Z','#da3729')}
 ${shape('M0 -66L10 -52 0 -38 -10 -52Z','#ffc968')}${shape('M0 -62L6 -52 0 -42 -6 -52Z','#ea452d')}
 ${line('M-20 103h40M-49 98h29M20 98h29M0 -27V63','#fff4be',2)}
</g>
${repeat(3,i=>'<g class="sparks sparks'+i+'">'+repeat(19,j=>shape('M'+(14+(j*73+i*24)%436)+' '+(70+(i*67+j*j*19)%142)+'l3 -7 1 6-4 3Z',j%3?'#ffc589':'#f74627'))+'</g>')}`
const scenes={orbit,tide,ember},cache=new Map()
export function emblem(id){
 if(!cache.has(id)){
   const t=document.createElement('template')
   t.innerHTML='<svg class="scene" aria-hidden="true" viewBox="0 0 460 240">'+scenes[id]()+'</svg>'
   cache.set(id,t.content.firstChild)
 }
 return cache.get(id).cloneNode(true)
}
