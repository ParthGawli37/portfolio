# Speaks every answer, tour stop and project of the guide with Kokoro-82M (Apache-2.0), voice af_heart. Usage: speak.py <answers.json> <out> <part> <parts> [only these ids]
import sys,json,re,subprocess,numpy as np,onnxruntime as ort
from kokoro_onnx import Kokoro
from kokoro_onnx.tokenizer import Tokenizer
src,out,k,n=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
d=json.load(open(src));story=json.load(open(src.replace('answers','story')));L=sorted({**{t['id']:t['say'] for t in d['topics']},**{'line-'+a:b for a,b in d['lines'].items()},**{'long-'+t['id']:t['say'] for t in d['long']},**{'world-'+a:b for a,b in d['worlds'].items()},**{'story-'+a:b['say'] for a,b in story.items()}}.items())[k::n]
if len(sys.argv)>5:L=[x for x in L if x[0] in sys.argv[5:]]
so=ort.SessionOptions();so.intra_op_num_threads=1
K=Kokoro.from_session(ort.InferenceSession('/tmp/voice/model/kokoro.onnx',so),'/tmp/voice/model/voices.bin');T=Tokenizer()
for id,s in L:
    p=T.phonemize(s.replace('SDET','S. D. E. T.'),'en-us')
    a,r=K.create(p,voice='af_heart',speed=.98,is_phonemes=True)
    a=a/np.abs(a).max()*.86;a=np.r_[np.zeros(1200),a,np.zeros(2400)].astype(np.float32)
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar',str(r),'-ac','1','-i','-','-ac','1','-b:a','48k',f'{out}/{id}.mp3'],input=a.tobytes(),check=True)
    print(id,round(len(a)/r,1),flush=True)
