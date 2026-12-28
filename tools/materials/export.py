"""Unpack the shared numerical texture arrays into PNG channels without resampling."""
from pathlib import Path
from base64 import b64decode
from struct import pack
import zlib,json
root=Path(__file__).parent
data=json.loads((root/'maps.json').read_text())
library=json.loads((root/'library.json').read_text())
N=data['size']
for channel in ['base','normal']:
 raw=zlib.decompress(b64decode(data[channel]))
 assert len(raw)==len(library)*4*N*N
 for layer in library:
  i=layer['layer']
  page=raw[i*N*N*4:(i+1)*N*N*4]
  target=root/'channels'/layer['name']
  target.mkdir(exist_ok=True,parents=True)
  def chunk(k,p):
   return pack('>I',len(p))+k+p+pack('>I',zlib.crc32(k+p))
  def png(name,gray=False):
   rows=[]
   for row in reversed(range(N)):
    r=page[row*4*N:(row+1)*4*N]
    rows.append(bytes([0])+(r[3::4] if gray else bytes(c for index,c in enumerate(r) if index%4!=3)))
   out=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',pack('>IIBBBBB',N,N,8,0 if gray else 2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows)))+chunk(b'IEND',b'')
   (target/(name+'.png')).write_bytes(out)
  png(channel)
  if channel=='base':png('roughness',True)
