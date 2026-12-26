"""Proxy de bancada (antigo). Uso, na raiz do repo: python ferramentas/preview_proxy.py 5123 . 1
A ficha vem do site PUBLICADO; os blocos das abas vem deste repo. Ver CONTEXTO_DUET.md. Precisa de webapp/static/doacao-pix.txt."""
import hashlib, json, os, re, sys, time, urllib.request, urllib.error
from pathlib import Path
from flask import Flask, Response, request, send_from_directory, render_template
RAIZ=Path(sys.argv[2]); ESPERA=float(sys.argv[3]) if len(sys.argv)>3 else 2.5
CACHE=Path(__file__).parent/"cache"; CACHE.mkdir(exist_ok=True)
app=Flask("medir",static_folder=None,template_folder=str(RAIZ/"webapp"/"templates"))
app.config["TEMPLATES_AUTO_RELOAD"]=True
# REAL=1 imita a Render gratis medida em 24/12: UM pedido por vez, ~0,25 s de ida e volta e ~700 KB/s
import threading
FILA=threading.Lock()
if os.environ.get("REAL")=="1":
    @app.before_request
    def _entra(): FILA.acquire()
    @app.teardown_request
    def _sai(e):
        try: FILA.release()
        except RuntimeError: pass
    @app.after_request
    def _rede(r):
        try: n=r.content_length or 0
        except Exception: n=0
        time.sleep(0.12+n/ (700*1024) if "gzip" in str(r.headers.get("Content-Encoding")) or n<200000 else 0.12+0.3*n/(700*1024))
        return r
@app.context_processor
def _c():
    def asset(f):
        p=RAIZ/"webapp"/"static"/f; return "/static/"+f+"?v="+str(int(p.stat().st_mtime) if p.exists() else 0)
    return {"asset":asset,"doacao_ativa":True,"doacao_pix":(RAIZ/"webapp"/"static"/"doacao-pix.txt").read_text().strip(),"doacao_url":""}
sys.path.insert(0,str(RAIZ/"webapp"))
from predios import registrar_predios
registrar_predios(app)
try:
    from terreno import registrar_terreno; registrar_terreno(app)
except Exception as e: print("sem terreno:",type(e).__name__)
def buscar(cam,dados=None,tipo=None):
    k=CACHE/hashlib.sha1((cam+"|"+(dados or b"").decode("latin1")).encode()).hexdigest()
    if k.exists():
        t,_,c=k.read_bytes().partition(b"\n"); return t.decode(),c
    h={"User-Agent":"local-preview","Cookie":"gab_interno=1"}
    if tipo: h["Content-Type"]=tipo
    with urllib.request.urlopen(urllib.request.Request("https://gabaritoarq.com.br"+cam,data=dados,headers=h),timeout=90) as r:
        t,c=r.headers.get("Content-Type") or "",r.read()
    k.write_bytes(t.encode()+b"\n"+c); return t,c
@app.route("/static/<path:a>")
def est(a):
    r=send_from_directory(RAIZ/"webapp"/"static",a); r.headers["Cache-Control"]="public, max-age=600"; return r
from busca import registrar_busca
registrar_busca(app)
from mercado import registrar_mercado
registrar_mercado(app)
@app.route("/e",methods=["POST"])
@app.route("/reportar",methods=["POST"])
@app.route("/reportar-desenho",methods=["POST"])
def _nada(): return {"ok":True}
@app.route("/recado",methods=["POST"])
def rec():
    print("RECADO",request.get_json(),flush=True); return {"ok":True}
@app.route("/apoiar")
def apo(): return render_template("apoiar.html")
@app.route("/sobre")
def sob(): return render_template("sobre.html")
@app.route("/")
def home(): return render_template("landing.html")

LABS={"rua":("lab-rua.js","LabRua","Voo até a rua","{voltar:true}"),
      "crescer":("lab-crescer.js","LabCrescer","Prédio subindo","{}"),
      "fachadas":("lab-fachadas.js","LabFachadas","Sol por fachada","{dia:'21/12'}")}
def lab(h,nome):
    "so na bancada: um botao que liga o experimento sobre a ficha"
    if nome not in LABS or 'class="ficha"' not in h: return h
    arq,obj,rot,op=LABS[nome]
    js=("""<script src="/static/%s?v=%d" defer></script><script>
try{localStorage.setItem('doacao_dispensado_ate',String(Date.now()+36e5))}catch(e){}
addEventListener('DOMContentLoaded',function(){
  var c=document.createElement('div'); c.style.cssText='position:fixed;left:12px;bottom:12px;z-index:100000;display:flex;gap:6px;flex-wrap:wrap';
  function bt(t,f){var b=document.createElement('button');b.textContent=t;b.style.cssText='background:#15202e;color:#fff;border:2px solid #fff;padding:12px 16px;font:600 14px sans-serif;cursor:pointer;box-shadow:0 6px 24px #0006';b.onclick=f;c.appendChild(b)}
  bt('\\u25B6 %s',function(){var me=this;scrollTo({top:0,behavior:'smooth'});
    if(!(window.GabaritoCena&&GabaritoCena.map)){me.style.opacity=.6;return setTimeout(function(){me.click()},600)}
    me.style.opacity=1;
    var tc=[].slice.call(document.querySelectorAll('button')).filter(function(x){return /Tela cheia/.test(x.textContent)})[0];
    if(tc&&'%s'!=='LabFachadas'&&!document.querySelector('.mapa-lote.cheio'))tc.click();
    setTimeout(function(){%s.rodar(%s).catch(function(e){console.error(e)})},900)});
  if(window.%s&&%s.parar||'%s'!=='LabFachadas') bt('Parar',function(){if(window.%s&&%s.parar)%s.parar()});
  var a=document.createElement('a');a.href='/novidades';a.textContent='\u2190 menu';a.style.cssText='background:#fff;color:#15202e;border:2px solid #15202e;padding:12px 16px;font:600 14px sans-serif;text-decoration:none';c.appendChild(a);
  document.body.appendChild(c);
});</script>""")%(arq,time.time(),rot,obj,obj,op,obj,obj,obj,obj,obj,obj)
    return h.replace('</body>',js+'</body>',1)
@app.route("/novidades")
def nov(): return send_from_directory(Path(__file__).parent,"novidades.html")
def abas(h):
    "encaixa na ficha publicada os blocos novos, lidos do template local (bancada do ramo tres-camadas)"
    from flask import render_template_string
    if 'class="ficha"' not in h or not re.search(r'data-zona="[^"]+"',h): return h   # lote sem zoneamento nao tem abas
    t=(RAIZ/"webapp"/"templates"/"consulta.html").read_text(encoding="utf-8").replace("\r\n","\n")
    def bloco(marca):
        i=t.rindex("    {% if resultado.zoneamento %}",0,t.index(marca)); j=t.index("\n    {% endif %}\n",t.index(marca))+len("\n    {% endif %}\n")
        return t[i:j]
    ctx=dict(resultado={"zoneamento":1,"lote_real":1},desenho={"sem_afastamentos":None},permalink="x")
    r=lambda m:render_template_string(bloco(m),**ctx)
    h=re.sub(r'\s*<div class="baixar-cel">.*?</div>','',h,count=1,flags=re.S)
    h=re.sub(r'\s*<div class="sol-cel">.*?</div>','',h,count=1,flags=re.S)
    h=h.replace('<article class="ficha">','<article class="ficha">'+r('class="abas"'),1)
    m=re.search(r'<section class="fsec fsec-estudo"',h); h=h[:m.start()]+r('aba-painel aba-estudar')+h[m.start():]
    h=h.replace('<dialog class="info-dialog" id="dlg-',r('aba-painel aba-levar')+'<dialog class="info-dialog" id="dlg-',1)
    h=h.replace('<div class="ficha-rodape">',r('class="aba-proximo"')+'<div class="ficha-rodape">',1)
    # Mercado: o painel (_mercado.html) com o bairro lido da ficha publicada
    import html as H
    def cel(n):
        x=re.search(r'<span class="k">'+n+r'</span>\s*<span class="v">([^<]+)</span>',h); return x.group(1).strip() if x else ""
    meta=re.search(r'id="ficha-meta"[^>]*data-bairro="([^"]*)"',h)
    of=H.unescape(cel("Bairro oficial")); pop=H.unescape(cel("Bairro popular") or (meta.group(1) if meta else ""))
    mk=render_template("_mercado.html",resultado={"bairro_popular":pop,"bairro_oficial":of,"bairro_oficial_secao":""})
    h=h.replace('<div class="aba-proximo">',mk+'<div class="aba-proximo">',1)
    st=RAIZ/"webapp"/"static"
    nomes=["abas.css","abas.js"]+[f for f in ("palco.css","estudo3d.css","levar.css","levar.js","mercado.css","mercado.js","palco.js","v2.css","v2.js","carta.js","apoio.css","apoio.js") if (st/f).exists()]
    extra="".join(('<link rel="stylesheet" href="/static/%s?v=%d">' if n.endswith(".css") else '<script src="/static/%s?v=%d" defer></script>')%(n,time.time()) for n in nomes)
    return h.replace('</head>',extra+'</head>',1)
@app.route("/<path:c>",methods=["GET","POST"])
def resto(c):
    if c=="consulta" and request.method=="GET" and not request.args: return render_template("consulta.html",resultado=None,modo="endereco")
    nome=request.args.get("lab"); q="&".join(x for x in request.query_string.decode().split("&") if not x.startswith("lab=")); d=None; t=None
    if request.method=="POST":
        from urllib.parse import urlencode
        if request.is_json: d=request.get_data(); t="application/json"
        else: d=urlencode([(k,v) for k,v in request.form.items(multi=True)]).encode(); t="application/x-www-form-urlencoded"
        time.sleep(0.5 if c.endswith("local") else ESPERA)
    try: tp,co=buscar("/"+c+("?"+q if q else ""),d,t)
    except urllib.error.HTTPError as e: return Response(e.read(),status=e.code)
    if tp.startswith("text/html"):
        h=co.decode()
        base=(RAIZ/"webapp"/"templates"/"base.html").read_text(encoding="utf-8")
        pad=r'<script>/\* chegada ao lote.*?</script>'; n=re.search(pad,base,re.S)
        if n: h=re.sub(pad,lambda m:n.group(0),h,count=1,flags=re.S)
        h=re.sub(r'(/static/[\w./-]+)\?v=\w+',lambda m:m.group(1)+"?v="+(str(int((RAIZ/"webapp"/m.group(1)[1:]).stat().st_mtime)) if (RAIZ/"webapp"/m.group(1)[1:]).exists() else "0"),h)
        h=lab(abas(h),nome)
        # prévia da mudança do template: número da Aeronáutica primeiro; patrimônio embaixo, em vermelho
        m=re.search(r'\s*<div class="cel cel-full cel-aviso"><span>⚠ Patrimônio cultural: altimetria máxima de <b>([^<]+)</b>.*?</span></div>',h,re.S)
        if m:
            h=h[:m.start()]+h[m.end():]
            nota='<div class="cel cel-full cel-aviso cel-outro"><span>⚠ Atenção: o <b>patrimônio cultural</b> (diretriz da Prefeitura, não a Aeronáutica) fixa <b>'+m.group(1)+'</b> para novas edificações neste lote. Vale o menor.</span></div>'
            i=h.find('O Gabarito não se responsabiliza por este valor',m.start()); j=h.find('</div>',i)+6
            if i>0: h=h[:j]+nota+h[j:]
        h=re.sub(r'vigente desde ([\d/]+)\. Não é a altura permitida no lote: patrimônio e ADE podem limitar bem mais\.',r'É o que a Aeronáutica libera, vigente desde \1. Outras regras podem exigir menos.',h)
        co=h.encode()
    return Response(co,content_type=tp)
if __name__=="__main__": app.run(port=int(sys.argv[1]),threaded=True)
