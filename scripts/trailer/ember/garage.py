"""Firebreak. A light tunnel, a wet floor and a single graphite SU7 Ultra."""
import os,math,bpy,random
from pathlib import Path
from mathutils import Vector
from math import pi,cos,sin,exp
bpy.ops.wm.read_factory_settings(use_empty=True)
path=Path(os.getenv('OUT','/tmp/ember/prev'))
path.mkdir(parents=True,exist_ok=True)
bpy.ops.import_scene.gltf(filepath='public/models/su7U2.glb',import_pack_images=False)
scene=bpy.context.scene
pr=bpy.context.preferences.addons['cycles'].preferences
pr.compute_device_type='METAL'
pr.refresh_devices()
for d in pr.devices:d.use=d.type=='METAL'
scene.render.engine='CYCLES'
scene.cycles.device='GPU'
scene.cycles.samples=int(os.getenv('SPP','4'))
scene.cycles.use_denoising=True
scene.cycles.use_adaptive_sampling=False
scene.cycles.max_bounces=4
scene.cycles.diffuse_bounces=1
scene.cycles.glossy_bounces=3
scene.cycles.transparent_max_bounces=4
scene.cycles.sample_clamp_indirect=4
scene.cycles.blur_glossy=.3
scene.render.use_persistent_data=True
scene.render.resolution_x=1920
scene.render.resolution_y=840
scene.render.resolution_percentage=int(os.getenv('SIZE','50'))
scene.render.image_settings.file_format='JPEG'
scene.render.image_settings.quality=99
scene.render.fps=24
scene.world=bpy.data.worlds.new('Pitch')
scene.world.color=(.001,.001,.002)
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
def node(m,t):return m.node_tree.nodes.new('ShaderNode'+t)
def link(m,x,y):m.node_tree.links.new(x,y)
def inp(s,key,value):s.inputs[key].default_value=value
def setup(m):
 m.use_nodes=True
 m.node_tree.nodes.clear()
 return node(m,'OutputMaterial')
def paint(m,c,metal,rough,coat=0):
 out=setup(m)
 s=node(m,'BsdfPrincipled')
 inp(s,'Base Color',(*c,1));inp(s,'Metallic',metal);inp(s,'Roughness',rough)
 inp(s,'Coat Weight',coat);inp(s,'Coat Roughness',.13)
 link(m,s.outputs[0],out.inputs[0])
 return s
def mat(label):return bpy.data.materials.new(label)
def glow(m,c,n):
 out=setup(m);s=node(m,'Emission');inp(s,'Color',(*c,1));inp(s,'Strength',n)
 link(m,s.outputs[0],out.inputs[0])
 return s
def box(label,p,scale,m):
 bpy.ops.mesh.primitive_cube_add(size=1,location=p)
 obj=bpy.context.object;obj.name=label;obj.dimensions=scale
 obj.data.materials.append(m)
 return obj
def track(o,at):o.rotation_euler=(Vector(at)-o.location).to_track_quat('-Z','Y').to_euler()
def light(p,at,w,h,c,energy):
 bpy.ops.object.light_add(type='AREA',location=p)
 o=bpy.context.object;track(o,at)
 o.data.shape='RECTANGLE';o.data.size=w;o.data.size_y=h;o.data.energy=energy;o.data.color=c
 return o
hot=(1,.026,.004)
cold=(.57,.81,1)
for m in list(bpy.data.materials):
 n=m.name
 if n=='Car_body':paint(m,(.088,.1,.118),.78,.235,.64)
 elif n=='灰色条':paint(m,(.025,.026,.028),.5,.33,.4)
 elif n=='dadeng':led=glow(m,(.71,.86,1),10)
 elif n=='Car_backlight':tail=glow(m,(1,.009,.002),12)
 elif n in ['Car_window','toumingboli','顶部玻璃']:
  paint(m,(.003,.004,.006),.44,.148,.52)
 elif n=='轮胎橡胶':paint(m,(.009,.009,.009),0,.54)
 elif n=='Car_backlight3' or n.endswith('078'):
  out=setup(m);link(m,node(m,'BsdfTransparent').outputs[0],out.inputs[0])
# Irregular brushed concrete, a wet top coat and micro ripples.
m=mat('Asphalt')
s=paint(m,(.025,.031,.042),.55,.27,.19)
tex=node(m,'NewGeometry')
noise=node(m,'TexNoise');inp(noise,'Scale',5.4);inp(noise,'Detail',6.0)
link(m,tex.outputs['Position'],noise.inputs[0])
bump=node(m,'Bump');inp(bump,'Strength',.43);inp(bump,'Distance',.013)
link(m,noise.outputs[0],bump.inputs['Height']);link(m,bump.outputs[0],s.inputs['Normal'])
link(m,bump.outputs[0],s.inputs['Coat Normal'])
mapper=node(m,'MapRange');inp(mapper,1,.25);inp(mapper,2,.75);inp(mapper,3,.13);inp(mapper,4,.48)
link(m,noise.outputs[0],mapper.inputs[0]);link(m,mapper.outputs[0],s.inputs['Roughness'])
box('Ground',(0,0,-.021),(60,60,.05),m)
dark=mat('Void');paint(dark,(.004,.006,.009),.25,.44)
red=mat('Light wall')
em=glow(red,hot,2.1)
geom=node(red,'NewGeometry')
sep=node(red,'SeparateXYZ');link(red,geom.outputs['Position'],sep.inputs[0])
ramp=node(red,'ValToRGB')
r=ramp.color_ramp;r.interpolation='EASE'
r.elements[0].color=(1,.145,.018,1)
r.elements[1].color=(.006,.00018,.00012,1)
for d,c in [(.14,(1,.027,.004,1)),(.55,(.36,.004,.0005,1))]:r.elements.new(d).color=c
mr=node(red,'MapRange');inp(mr,2,1.88)
link(red,sep.outputs[2],mr.inputs[0]);link(red,mr.outputs[0],ramp.inputs[0]);link(red,ramp.outputs[0],em.inputs[0])
for side in (-1,1):
 box('Horizon',(side*7,0,2.5),(.04,22,5),red)
box('Skyline',(0,4.6,2.5),(16,.06,5),red)
for i in range(-15,16):
 box('Louvre',(i*.52,4.5,1.7),(.028,.035,3.4),dark)
for x in (-6.94,6.94):
 for i in range(-22,22):box('Rib',(x,.52*i,1.7),(.03,.026,3.4),dark)
white=mat('Arc');glow(white,(.99,.18,.022),26)
for j in [-1,1]:
 box('Strip',(j*6.94,0,.091),(.045,20,.021),white)
box('Strip',(0,4.38,.091),(14,.04,.02),white)
for y in (-1.18,1.18):
 box('Runway',(0,y,.0045),(42,.014,.001),white)
key=light((.1,-1.85,2.25),(.1,0,.36),4.8,.25,cold,23)
back=light((.1,1.52,1.88),(.1,0,.41),3.8,.18,(1,.21,.085),48)
sweep=light((1.2,-1.65,1.26),(.1,0,.33),3.4,.075,cold,12)
light((.1,.04,3),(.1,0,.28),4.2,1.2,(.67,.82,1),8)
bpy.ops.object.camera_add()
cam=bpy.context.object;scene.camera=cam
cam.data.clip_start=.02
cam.data.dof.use_dof=True
cam.data.dof.aperture_fstop=2.8
def frame(f):
 if f<48:
  u=f/48
  a=1.7-.67*u
  rad=6.4-1.56*u
  cam.location=(.15+rad*cos(a),-rad*sin(a),.265+.19*u)
  aim=(.15,0,.36);lens=49+3*u
 elif f<72:
  u=(f-48)/24
  cam.location=(-2.93+.42*u,-.6-.78*u,.44+.17*u)
  aim=(-.91,0,.424);lens=49
 elif f<96:
  u=(f-72)/24
  cam.location=(2.11+.54*u,-1.46+.47*u,.62-.32*u)
  aim=(.86,-.16,.34);lens=49
 else:
  u=(f-96)/24
  cam.location=(3.91-.86*u,-2.56-1.68*u,.22+.41*u)
  aim=(.14,0,.375);lens=55-6*u
 sweep.location.x=2-3.8*u;track(sweep,(.2,0,.36))
 inp(em,"Strength",.025+1.87*min(1,max(0,(f-6)/8))**2)
 key.data.energy=2+22*min(1,max(0,(f-7)/14))
 inp(led,'Strength',.03 if f<12 else 16)
 inp(tail,'Strength',.04 if f<12 else 22)
 cam.data.lens=lens
 cam.data.dof.focus_distance=(Vector(aim)-cam.location).length-.16
 track(cam,aim)
 scene.render.filepath=str(path/f'{f:04d}.jpg')
 bpy.ops.render.render(write_still=True)
for f in map(int,os.getenv('FRAMES','0,25,46,55,70,74,94,99,119').split(',')):frame(f)
