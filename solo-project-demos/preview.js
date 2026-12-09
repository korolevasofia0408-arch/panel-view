const root=document.getElementById('root');
const slug=document.body.dataset.project;

function browserApi(seed={}) {
  const memory=new Map();
  function read(name, fallback) {
    if (memory.has(name)) return memory.get(name);
    try { return JSON.parse(localStorage.getItem('demo:'+slug+':'+name)) ?? fallback; }
    catch { return fallback; }
  }
  function write(name,value) {
    memory.set(name,value);
    try { localStorage.setItem('demo:'+slug+':'+name,JSON.stringify(value)); } catch {}
  }
  function patch(rows,id,change) {
    const row=rows.find(item=>item.id===id);
    if (!row) return null;
    Object.assign(row,change);
    return row;
  }
  const createdAt=new Date().toISOString();
  const baseline=(seed.SEED_IDEAS??[]).map((idea,index)=>({...idea,id:index+1,stepByStepPlan:JSON.stringify(idea.stepByStepPlan),isCustom:false,upvotes:5+index%12,createdAt}));
  const tasksBaseline=(seed.LAUNCH_TASKS_SEED??[]).map((task,index)=>({...task,id:index+1,isCompleted:false,notes:''}));
  const idFor=rows=>Math.max(Date.now(),...rows.map(row=>row.id+1));
  return async (input,request={})=>{
    const url=new URL(input,location.href);
    const route=url.pathname.replace(/^\/api\//,'');
    const method=request.method??'GET';
    const body=request.body ? JSON.parse(request.body) : {};
    const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    if (slug==='vibemoney') {
      if(route==='favorites'){
        if(method==='POST'){
          const favorites=read(route,[]);
          write(route,favorites.includes(body.ideaId)?favorites.filter(id=>id!==body.ideaId):[...favorites,body.ideaId]);
        }
        return response({favorites:read(route,[])});
      }
      if(route==='custom-ideas'||route==='plans'){
        const rows=read(route,[]);
        const list=route==='plans'?'plans':'ideas';
        if(method==='GET')return response({[list]:rows});
        const row={...body,id:idFor(rows),createdAt:new Date().toISOString()};
        write(route,route==='plans'?[row,...rows].slice(0,20):[...rows,row]);
        return response({[route==='plans'?'plan':'idea']:row});
      }
    }
    const ideas=[...baseline,...read('custom',[])].map(item=>({...item,upvotes:item.upvotes+(read('votes',{})[item.id]??0)}));
    if(route==='ideas'){
      if(method==='GET')return response({success:true,ideas});
      const custom=read('custom',[]);
      const id=idFor(ideas);
      const idea={category:'micro_saas',timeToBuild:'2-3 дня',devDifficulty:'Легко',marketingDifficulty:'Легко',targetAudience:'Инди-хакеры и фрилансеры',monetization:'Подписка $19/мес',pricePoint:'$19/мес',mrrPotential:'$500–$2,500/мес',viabilityScore:80,techStack:['Next.js','Tailwind CSS'],firstCustomersChannel:'Профильные сообщества',whyGoodForVibecoder:'Короткий цикл запуска',region:'all',...body,id,slug:'custom-'+id,isCustom:true,upvotes:1,createdAt:new Date().toISOString(),stepByStepPlan:JSON.stringify([{day:1,title:'Проверка спроса',task:'Покажи предложение потенциальным клиентам'},{day:2,title:'Первая версия',task:'Собери основной сценарий'},{day:3,title:'Обратная связь',task:'Проверь продукт на реальной задаче'}]),masterPrompt:body.masterPrompt||'Собери MVP для идеи: '+body.title+'. Главная задача: '+body.description};
      write('custom',[...custom,idea]);
      return response({success:true,idea});
    }
    const vote=route.match(/^ideas\/(\d+)\/upvote$/);
    if(vote&&method==='POST'){
      const votes=read('votes',{});
      const id=Number(vote[1]);
      votes[id]=(votes[id]??0)+1;
      write('votes',votes);
      return response({success:true});
    }
    if(route==='projects'){
      let projects=read(route,[]);
      if(method==='GET')return response({success:true,projects:projects.map(item=>({...item,idea:ideas.find(idea=>idea.id===item.ideaId)??null}))});
      const now=new Date().toISOString();
      let project;
      if(method==='POST'){
        const old=projects.find(item=>item.ideaId===body.ideaId);
        project=old?Object.assign(old,body,{updatedAt:now}):{status:'planned',targetMrr:500,progressPercent:body.status==='building'?50:10,...body,id:idFor(projects),createdAt:now,updatedAt:now};
        if(!old)projects=[project,...projects];
      }else if(method==='PATCH'){
        project=patch(projects,body.id,{...body,updatedAt:now});
      }else if(method==='DELETE'){
        projects=projects.filter(item=>item.id!==Number(url.searchParams.get('id')));
      }
      write(route,projects);
      return response({success:true,project});
    }
    if(route==='launch-tasks'){
      const tasks=read(route,tasksBaseline);
      if(method==='GET')return response({success:true,tasks});
      const task=patch(tasks,body.id,body);
      write(route,tasks);
      return response({success:!!task,task},task?200:404);
    }
    return response({success:false,error:'Маршрут недоступен'},404);
  };
}

async function start(){
  const [react,dom,jsx,icons,confetti,response]=await Promise.all([
    import('react'),import('react-dom/client'),import('react/jsx-runtime'),import('lucide-react'),
    slug==='vibelaunch'?import('canvas-confetti'):Promise.resolve(null),fetch('./modules.json')
  ]);
  if(!response.ok)throw Error('Не удалось загрузить исходники');
  if(!window.Babel)throw Error('Компилятор не загрузился');
  const sources=await response.json();
  const externals={'react':react,'react/jsx-runtime':jsx,'lucide-react':icons,'canvas-confetti':confetti};
  const modules=new Map();
  let api;
  function compile(id){
    if(modules.has(id))return modules.get(id).exports;
    const source=sources[id];
    if(!source)throw Error('Модуль недоступен: '+id);
    const {code}=Babel.transform(source,{filename:id,presets:[['typescript',{allExtensions:true,isTSX:id.endsWith('.tsx')}],['react',{runtime:'automatic'}]],plugins:['transform-modules-commonjs']});
    const module={exports:{}};
    modules.set(id,module);
    function require(spec){
      if(Object.hasOwn(externals,spec))return externals[spec];
      const base=spec.startsWith('@/') ? spec.slice(2) : new URL(spec,'https://source.invalid/'+id).pathname.slice(1);
      const file=[base,base+'.ts',base+'.tsx',base+'/index.ts'].find(candidate=>Object.hasOwn(sources,candidate));
      if(!file)throw Error('Импорт недоступен: '+spec);
      return compile(file);
    }
    new Function('module','exports','require','fetch',code)(module,module.exports,require,(...args)=>api(...args));
    return module.exports;
  }
  api=browserApi(slug==='vibelaunch'?compile('lib/seed-data.ts'):{});
  const Page=compile('app/page.tsx').default;
  root.className='';
  dom.createRoot(root).render(react.createElement(Page));
}

if(typeof document!=='undefined') {
  start().catch(error=>{
    root.textContent='Не удалось загрузить демо: '+error.message+'. Обнови страницу и проверь доступ к библиотекам.';
    console.error(error);
  });
}
