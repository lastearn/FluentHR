let engine,mode,streamer,live=false;
const progress=text=>postMessage({progress:text});
self.onmessage=async({data:d})=>{
 try{
 if(d.load){
 mode=d.load;
 if(mode==='gpu'){
 if(!navigator.gpu)throw Error('gpu');
 const adapter=await navigator.gpu.requestAdapter();
 if(!adapter)throw Error('gpu');
 const fp=adapter.features.has('shader-f16')?'16':'32';
 progress('Подключаю WebLLM…');
 const lib=await import('https://esm.run/@mlc-ai/web-llm@0.2.79').catch(()=>import('https://esm.sh/@mlc-ai/web-llm@0.2.79?bundle'));
 engine=await lib.CreateMLCEngine('Qwen2.5-1.5B-Instruct-q4f'+fp+'_1-MLC',{initProgressCallback:p=>progress('WebLLM · '+Math.round(p.progress*100)+'% · '+p.text.slice(0,95))},{context_window_size:2048});
 }else{
 progress('Подключаю Transformers.js…');
 const {pipeline,env,TextStreamer}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
 env.allowLocalModels=false;env.backends.onnx.wasm.numThreads=1;
 env.backends.onnx.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/';
 engine=await pipeline('text-generation','HuggingFaceTB/SmolLM2-360M-Instruct',{device:'wasm',dtype:'q8',progress_callback:p=>{if(p.status==='progress'&&p.file?.endsWith('.onnx'))progress('Загрузка модели · '+(p.total?Math.round(p.loaded/p.total*100)+'%':Math.round(p.loaded/1048576)+' МБ'));if(p.status==='done'&&p.file?.endsWith('.onnx'))progress('Запускаю модель…')}});
 streamer=new TextStreamer(engine.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:delta=>live&&postMessage({delta})});
 }
 postMessage({ready:true});return
 }
 let text;live=!!d.live;
 if(mode==='gpu'){const out=await engine.chat.completions.create({messages:d.messages,max_tokens:d.tokens,temperature:0.45,repetition_penalty:1.08,stream:true});text="";for await(const chunk of out){const delta=chunk.choices[0]?.delta?.content;if(delta){text+=delta;live&&postMessage({delta})}}}
 else{const out=await engine(d.messages,{streamer,max_new_tokens:d.tokens,do_sample:false,repetition_penalty:1.12,return_full_text:false});let g=out[0].generated_text;text=typeof g==='string'?g:g.at(-1)?.content}
 if(!text?.trim())throw Error('empty');
 postMessage({text:text.trim()})
 }catch(e){postMessage({error:e.message==='gpu'?'gpu':d.load?'download':'generation'})}
}