import json,sys
d=json.load(open(sys.argv[1]))['res']; dest=sys.argv[2]
PEQ={'e','de','da','do','das','dos','em','a','o'}
def tc(s):
    out=[]
    for i,w in enumerate(s.lower().split()):
        if w.strip(':,') in ('lgpd','ia'): out.append(w.upper()); continue
        if w=='devops': out.append('DevOps'); continue
        if w=='bi': out.append('BI'); continue
        if w=='powerpoint': out.append('PowerPoint'); continue
        if i>0 and w in PEQ: out.append(w); continue
        out.append(w[:1].upper()+w[1:])
    return ' '.join(out)
temas=[]
for nome,q in d:
    if not temas or temas[-1]['nome_pdf']!=nome:
        temas.append({'nome_pdf':nome,'nome':tc(nome),'qs':[]})
    temas[-1]['qs'].append(q)
idx=[]
for i,t in enumerate(temas,1):
    fn='%02d.json'%i
    json.dump(t['qs'],open(dest+'/'+fn,'w'),ensure_ascii=False,separators=(',',':'))
    qs=t['qs']
    idx.append({'id':i,'nome':t['nome'],'arquivo':fn,'total':len(qs),'ce':sum(1 for q in qs if q.get('ce')),'de':qs[0]['n'],'ate':qs[-1]['n']})
json.dump({'titulo':'4.500 Questões de Informática','temas':idx},open(dest+'/index.json','w'),ensure_ascii=False,indent=1)
for x in idx: print(x['id'],x['nome'],x['total'],x['ce'])
