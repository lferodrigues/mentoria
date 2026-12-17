import pdfplumber, sys, re, json
from collections import defaultdict
PDF=sys.argv[1]; OUT=sys.argv[2]
pdf=pdfplumber.open(PDF)
MID=297.6
def page_lines(p):
    chars=[c for c in p.chars if c['top']<800]
    cols=[[c for c in chars if c['x0']<MID],[c for c in chars if c['x0']>=MID]]
    out=[]
    for col in cols:
        rows=defaultdict(list)
        for c in col: rows[round(c['top'])].append(c)
        # merge close tops
        keys=sorted(rows); merged=[]
        for k in keys:
            if merged and k-merged[-1][0]<=2: merged[-1][1].extend(rows[k])
            else: merged.append([k,list(rows[k])])
        for top,cs in merged:
            cs.sort(key=lambda c:c['x0'])
            runs=[]; prevx=None
            for c in cs:
                b='Bold' in c['fontname']; t=c['text']
                if prevx is not None and c['x0']-prevx>1.5 and t!=' ' : t=' '+t
                prevx=c['x1']
                if runs and runs[-1][0]==b: runs[-1][1]+=t
                else: runs.append([b,t])
            runs=[[b,re.sub(r'\s+',' ',t)] for b,t in runs]
            nonsp=[c for c in cs if c['text'].strip()] or cs
            x0=nonsp[0]['x0']-(0 if nonsp[0]['x0']<MID else MID)
            mono=bool(nonsp) and all('Mono' in c['fontname'] for c in nonsp)
            cw=nonsp[0]['width'] if nonsp else 6
            out.append({'x':x0,'top':top,'runs':runs,'mono':mono,'cw':cw,'text':re.sub(r'\s+',' ',''.join(t for _,t in runs)).strip()})
    return out
TEMAS=[("QUESTÕES GERAIS",1,30),("HARDWARE E SOFTWARE",31,63),("WINDOWS, ARQUIVOS E PASTAS",64,107),("MICROSOFT WORD E EDIÇÃO DE TEXTOS",108,138),("MICROSOFT EXCEL E PLANILHAS",139,175),("MICROSOFT POWERPOINT",176,190),("INTERNET E NAVEGADORES",191,209),("E-MAIL, NUVEM E COLABORAÇÃO",210,224),("SEGURANÇA DA INFORMAÇÃO E LGPD",225,244),("INTELIGÊNCIA ARTIFICIAL",245,250),("REDES DE COMPUTADORES",251,772),("SEGURANÇA DA INFORMAÇÃO",773,1056),("PROGRAMAÇÃO EM PYTHON",1057,2262),("ALGORITMOS E ESTRUTURAS DE DADOS",2263,2447),("BANCO DE DADOS",2448,2757),("SISTEMAS OPERACIONAIS",2758,3029),("HARDWARE E PERIFÉRICOS",3030,3132),("SISTEMAS DE NUMERAÇÃO E UNIDADES",3133,3272),("ARQUIVOS E FORMATOS",3273,3362),("EXCEL E WORD: FUNÇÕES E RECURSOS",3363,3819),("INTERNET E WEB",3820,3997),("NUVEM, VIRTUALIZAÇÃO E DEVOPS",3998,4090),("ENGENHARIA DE SOFTWARE",4091,4160),("INTELIGÊNCIA ARTIFICIAL E DADOS",4161,4250),("IA GENERATIVA E GENERALISTA",4251,4350),("CANVA",4351,4400),("PHOTOSHOP",4401,4450),("POWER BI",4451,4500)]
TEMA_NAMES={t[0] for t in TEMAS}
QRE=re.compile(r'^QUESTÃO (\d[\d.]*)$')
# ---------- questions: pages 2..256
lines=[]
for i in range(1,256): lines+= [dict(l,page=i+1) for l in page_lines(pdf.pages[i])]
qs={}; cur=None
for l in lines:
    t=l['text']
    m=QRE.match(t)
    if m:
        n=int(m.group(1).replace('.',''))
        cur={'n':n,'stmt':[],'opts':[]}; qs[n]=cur; continue
    if cur is None: continue
    if t in TEMA_NAMES or t=='GABARITO': 
        if t=='GABARITO': cur=None
        continue
    # split runs at bold option labels
    segs=[]  # (label or None, text)
    for b,rt in l['runs']:
        if b:
            parts=re.split(r'(\([A-E]\))',rt)
            for p in parts:
                if re.fullmatch(r'\([A-E]\)',p): segs.append([p[1],''])
                elif p.strip():
                    if segs: segs[-1][1]+=p
                    else: segs.append([None,'\x01'+p.strip()+'\x02 ' if not cur['opts'] else p])
        else:
            if segs: segs[-1][1]+=rt
            else: segs.append([None,rt])
    for lab,txt in segs:
        if lab: cur['opts'].append([lab,txt.strip()])
        elif cur['opts']: cur['opts'][-1][1]=(cur['opts'][-1][1]+' '+txt.strip()).strip()
        else: cur['stmt'].append({'t':txt.strip() if not l['mono'] else txt.rstrip(),'mono':l['mono'],'x':l['x'],'cw':l['cw'],'top':l['top']})
# ---------- comments pages 267..487
clines=[]
for i in range(266,487): clines+=page_lines(pdf.pages[i])
com={}; cur=None
for l in clines:
    t=l['text']
    m=re.match(r'^QUESTÃO (\d[\d.]*) ?Resposta: ([A-E])(\*?)$',t)
    if m:
        n=int(m.group(1).replace('.',''))
        cur={'n':n,'r':m.group(2),'star':bool(m.group(3)),'head':[],'body':[]}; com[n]=cur; continue
    if cur is None or t in TEMA_NAMES: continue
    allbold=all(b for b,x in l['runs'] if x.strip())
    if allbold and not cur['body']: cur['head'].append(t)
    else: cur['body'].append(l)
def code_block(ls):
    mx=min(l['x'] for l in ls)
    return '```\n'+'\n'.join(' '*max(0,round((l['x']-mx)/l['cw']))+l['t'].strip() for l in ls)+'\n```'
def join_mixed(parts, para_gap=None):
    out=[]; buf=[]; prevtop=None
    i=0
    while i<len(parts):
        p=parts[i]
        if p['mono']:
            j=i
            while j<len(parts) and parts[j]['mono']: j+=1
            out.append(('code',code_block(parts[i:j]))); i=j; prevtop=None; continue
        newpara = para_gap and prevtop is not None and (p['top']-prevtop>para_gap or p['top']<prevtop)
        if out and out[-1][0]=='text' and not newpara: out[-1]=('text',out[-1][1]+' '+p['t'])
        else: out.append(('text',p['t']))
        prevtop=p['top']; i+=1
    res=[]
    for k,t in out:
        t=t.strip()
        if k=='text': t=re.sub(r'(?<=[.:?;]) (?=(?:I|II|III|IV|V)\. )','\n',t)
        if t: res.append(t)
    return '\n'.join(res)
def join_stmt_old(parts):
    out=''
    for p in parts:
        if not p: continue
        if re.match(r'^(I|II|III|IV|V|VI|VII|VIII|IX|X)[\.\)\-–] ',p) or re.match(r'^[•\-–] ',p) or p.startswith('>>>') or re.match(r'^(def |for |if |while |print\(|return |import |class |else|elif )',p):
            out+='\n'+p
        else: out+=(' ' if out and not out.endswith('\n') else '')+p
    return out.strip()
def join_body(ls):
    # paragraph break when a line starts after vertical gap > 16
    out=''; prev=None
    for l in ls:
        if prev is not None and l['top']-prev>16 or (prev is not None and l['top']<prev): out+='\n'
        elif out: out+=' '
        out+=l['text']; prev=l['top']
    return re.sub(r' *\n *','\n',out).strip()
res=[]; problems=[]
for nome,a,b in TEMAS:
    for n in range(a,b+1):
        q=qs.get(n); c=com.get(n)
        if not q or not c: problems.append((n,'missing',bool(q),bool(c))); continue
        labels=[x[0] for x in q['opts']]
        tipo='ce' if labels==['C','E'] else 'me'
        if tipo=='me' and labels!=['A','B','C','D']: problems.append((n,'labels',labels))
        st=join_mixed(q['stmt'])
        fonte=None
        m=re.match(r'^\x01\((Adaptada[^)]*)\)\x02 ?',st)
        if m: fonte=m.group(1); st=st[m.end():]
        st=st.replace('\x01','').replace('\x02','').strip()
        item={'n':n,'t':st,'g':c['r'],'e':join_mixed([{'t':l['text'] if not l['mono'] else ''.join(t for _,t in l['runs']),'mono':l['mono'],'x':l['x'],'cw':l['cw'],'top':l['top']} for l in c['body']],16)}
        if fonte: item['f']=fonte
        if c['star']: item['obs']=1
        if tipo=='me': item['o']=[x[1] for x in q['opts']]
        else: item['ce']=1
        res.append((nome,item))
json.dump({'res':res,'problems':problems},open(OUT,'w'),ensure_ascii=False)
print(len(res),len(problems)); print(problems[:30])
