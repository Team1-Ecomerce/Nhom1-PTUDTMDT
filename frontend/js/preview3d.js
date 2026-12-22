let activeViewer=null;

function paperMaterial(material){
  const THREE=window.THREE;
  if(material==='Kraft')return new THREE.MeshPhysicalMaterial({color:'#805a36',roughness:.9});
  if(material==='Ivory')return new THREE.MeshPhysicalMaterial({color:'#c5b69a',roughness:.8});
  if(material==='Couche')return new THREE.MeshPhysicalMaterial({color:'#cbb99b',roughness:.38,clearcoat:.25,clearcoatRoughness:.3});
  if(material==='Decal nhựa')return new THREE.MeshPhysicalMaterial({color:'#d6c5a5',roughness:.3,clearcoat:.3,clearcoatRoughness:.22});
  if(material==='Carton sóng')return new THREE.MeshPhysicalMaterial({color:'#90714b',roughness:.96});
  return new THREE.MeshPhysicalMaterial({color:'#9e8059',roughness:.9});
}

function dispatchPreviewError(message){
  window.dispatchEvent(new CustomEvent('epack:preview3d-error',{detail:{message}}));
}

function init3DViewer(containerId){
  const THREE=window.THREE;
  if(!THREE?.WebGLRenderer||!THREE.OrbitControls)throw new Error('Three.js hoặc OrbitControls chưa được tải.');
  const container=document.getElementById(containerId);
  if(!container)throw new Error(`Không tìm thấy khung xem trước 3D "${containerId}".`);

  const scene=new THREE.Scene();
  scene.background=new THREE.Color('#e3e3df');
  const camera=new THREE.PerspectiveCamera(36,1,.1,100);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  if('outputColorSpace' in renderer)renderer.outputColorSpace=THREE.SRGBColorSpace;
  else renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.75;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label','Mô hình 3D bao bì, kéo để xoay và cuộn để thu phóng');
  container.replaceChildren(renderer.domElement);

  scene.add(new THREE.HemisphereLight('#ffffff','#c3c0b6',.65));
  const keyLight=new THREE.DirectionalLight('#fff4df',1.1);
  keyLight.position.set(-4,7,5);
  keyLight.castShadow=true;
  keyLight.shadow.mapSize.set(1024,1024);
  keyLight.shadow.camera.near=.1;
  keyLight.shadow.camera.far=20;
  keyLight.shadow.camera.left=-5;
  keyLight.shadow.camera.right=5;
  keyLight.shadow.camera.top=5;
  keyLight.shadow.camera.bottom=-5;
  keyLight.shadow.bias=-.0005;
  scene.add(keyLight);
  const fillLight=new THREE.DirectionalLight('#e5efff',.35);
  fillLight.position.set(4,3,-4);
  scene.add(fillLight);

  const floor=new THREE.Mesh(
    new THREE.PlaneGeometry(30,30),
    new THREE.MeshBasicMaterial({color:'#e3e3df'})
  );
  floor.rotation.x=-Math.PI/2;
  floor.position.y=-.025;
  floor.receiveShadow=true;
  scene.add(floor);

  const controls=new THREE.OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true;
  controls.dampingFactor=.075;
  controls.enableZoom=true;
  controls.minDistance=3.2;
  controls.maxDistance=10;
  controls.minPolarAngle=.02;
  controls.maxPolarAngle=Math.PI-.02;
  controls.target.set(0,1.1,0);

  const modelRoot=new THREE.Group();
  scene.add(modelRoot);
  const loader=new THREE.TextureLoader();
  let modelHeight=2.2;
  let currentProductType=null;
  let generation=0;
  let visible=false;
  let disposed=false;

  function resize(){
    const width=container.clientWidth,height=container.clientHeight;
    if(!width||!height)return;
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
  }

  function modelTargetY(){
    return currentProductType==='bag'?modelHeight*.55:Math.max(.18,modelHeight*.46);
  }

  function resetView(){
    const targetY=modelTargetY();
    const extraHeight=currentProductType==='bag' ? modelHeight*.2 : currentProductType==='tube' ? .35 : 0;
    const modelExtent=modelHeight+extraHeight;
    const zoomFactor=currentProductType==='tube'?2.8:2.45;
    const distance=Math.min(9.8,Math.max(6.8,modelExtent*zoomFactor));
    camera.position.set(distance*.58,targetY+distance*.32,distance*.69);
    controls.target.set(0,targetY,0);
    controls.update();
  }

  function clearModel(){
    const disposedMaterials=new Set();
    const disposedTextures=new Set();
    modelRoot.traverse(object=>{
      if(object.geometry)object.geometry.dispose();
      if(object.material){
        const materials=Array.isArray(object.material)?object.material:[object.material];
        materials.forEach(material=>{
          if(disposedMaterials.has(material))return;
          disposedMaterials.add(material);
          if(material.map&&!disposedTextures.has(material.map)){
            disposedTextures.add(material.map);
            material.map.dispose();
          }
          material.dispose();
        });
      }
    });
    modelRoot.clear();
  }

  function addMesh(geometry,material,position=[0,0,0],parent=modelRoot){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(...position);
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }

  function addOutline(geometry,position=[0,0,0]){
    const lines=new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry,18),
      new THREE.LineBasicMaterial({color:'#93a892',transparent:true,opacity:.72})
    );
    lines.position.set(...position);
    modelRoot.add(lines);
    return lines;
  }

  function addLine(points,color='#aebdad'){
    const geometry=new THREE.BufferGeometry().setFromPoints(points.map(point=>new THREE.Vector3(...point)));
    const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color,transparent:true,opacity:.9}));
    modelRoot.add(line);
    return line;
  }

  function roundedRectShape(width,height,radius){
    const shape=new THREE.Shape();
    const x=width/2,y=height/2,r=Math.min(radius,x,y);
    shape.moveTo(-x+r,-y);
    shape.lineTo(x-r,-y);
    shape.quadraticCurveTo(x,-y,x,-y+r);
    shape.lineTo(x,y-r);
    shape.quadraticCurveTo(x,y,x-r,y);
    shape.lineTo(-x+r,y);
    shape.quadraticCurveTo(-x,y,-x,y-r);
    shape.lineTo(-x,-y+r);
    shape.quadraticCurveTo(-x,-y,-x+r,-y);
    return shape;
  }

  function dieCutShape(width,height){
    const shape=new THREE.Shape();
    const points=64;
    for(let index=0;index<points;index++){
      const angle=(index/points)*Math.PI*2;
      const scallop=1-.035*Math.cos(angle*8);
      const x=Math.cos(angle)*width*.5*scallop;
      const y=Math.sin(angle)*height*.5*scallop;
      if(index===0)shape.moveTo(x,y);
      else shape.lineTo(x,y);
    }
    shape.closePath();
    return shape;
  }

  function normalizeDimensions(productType,dimensions){
    const values=Array.isArray(dimensions)?dimensions.map(Number):[];
    let length=values[0]>0?values[0]:120;
    let width=values[1]>0?values[1]:80;
    let height=values[2]>0?values[2]:45;
    if(productType==='tube'){
      length=values[0]>0?values[0]:75;
      width=length;
      height=values[2]>0?values[2]:150;
    }else if(productType==='label'){
      length=values[0]>0?values[0]:60;
      width=values[1]>0?values[1]:40;
      height=.06;
    }else if(productType==='bag'){
      length=values[0]>0?values[0]:250;
      width=values[1]>0?values[1]:120;
      height=values[2]>0?values[2]:320;
    }
    const factor=3.1/Math.max(length,width,height);
    return {length:length*factor,width:width*factor,height:height*factor};
  }

  function buildModel(productType,dimensions,materialName,artworkUrl,logoUrl,logoPlacement,hideEpackMark){
    generation+=1;
    const buildId=generation;
    clearModel();
    const size=normalizeDimensions(productType,dimensions);
    const material=paperMaterial(materialName||(productType==='label'?'Couche':'Kraft'));
    const surfaceMaterials=[];
    const edgeMaterial={
      logoWidth:size.length*.46,
      logoHeight:size.height*.34,
      logoY:size.height*.53,
      logoZ:size.width/2+.018,
      topY:size.height+.025,
      topX:0,
      topZ:0
    };
    modelHeight=size.height;
    let logoSurface=edgeMaterial;
    const addPaperMesh=(geometry,position=[0,0,0],parent=modelRoot)=>{
      const surfaceMaterial=material.clone();
      surfaceMaterials.push(surfaceMaterial);
      return addMesh(geometry,surfaceMaterial,position,parent);
    };

    if(productType==='box'){
      const baseHeight=size.height*.66;
      const wall=Math.min(size.length,size.width)*.035;
      const floorThickness=Math.max(.045,size.height*.055);
      const baseWallHeight=baseHeight-floorThickness;
      addPaperMesh(new THREE.BoxGeometry(size.length,floorThickness,size.width),[0,floorThickness/2,0]);
      addPaperMesh(new THREE.BoxGeometry(wall,baseWallHeight,size.width),[-size.length/2+wall/2,floorThickness+baseWallHeight/2,0]);
      addPaperMesh(new THREE.BoxGeometry(wall,baseWallHeight,size.width),[size.length/2-wall/2,floorThickness+baseWallHeight/2,0]);
      addPaperMesh(new THREE.BoxGeometry(size.length-2*wall,baseWallHeight,wall),[0,floorThickness+baseWallHeight/2,-size.width/2+wall/2]);
      addPaperMesh(new THREE.BoxGeometry(size.length-2*wall,baseWallHeight,wall),[0,floorThickness+baseWallHeight/2,size.width/2-wall/2]);
      addMesh(
        new THREE.BoxGeometry(size.length-2*wall,.012,size.width-2*wall),
        new THREE.MeshPhysicalMaterial({color:'#563b25',roughness:.96}),
        [0,floorThickness+.01,0]
      );

      const lidHeight=Math.max(.2,size.height*.27);
      const lidWallHeight=lidHeight*.76;
      const lidTopThickness=lidHeight-lidWallHeight;
      const lidLength=size.length*1.035;
      const lidWidth=size.width*1.035;
      const lidWall=Math.min(lidLength,lidWidth)*.035;
      const lidBottom=baseHeight+Math.max(.2,size.height*.17);
      const lidX=-size.length*.22;
      const lidZ=-size.width*.15;
      addPaperMesh(
        new THREE.BoxGeometry(lidLength,lidTopThickness,lidWidth),
        [lidX,lidBottom+lidWallHeight+lidTopThickness/2,lidZ]
      );
      addPaperMesh(
        new THREE.BoxGeometry(lidWall,lidWallHeight,lidWidth),
        [lidX-lidLength/2+lidWall/2,lidBottom+lidWallHeight/2,lidZ]
      );
      addPaperMesh(
        new THREE.BoxGeometry(lidWall,lidWallHeight,lidWidth),
        [lidX+lidLength/2-lidWall/2,lidBottom+lidWallHeight/2,lidZ]
      );
      addPaperMesh(
        new THREE.BoxGeometry(lidLength-2*lidWall,lidWallHeight,lidWall),
        [lidX,lidBottom+lidWallHeight/2,lidZ-lidWidth/2+lidWall/2]
      );
      addPaperMesh(
        new THREE.BoxGeometry(lidLength-2*lidWall,lidWallHeight,lidWall),
        [lidX,lidBottom+lidWallHeight/2,lidZ+lidWidth/2-lidWall/2]
      );
      modelHeight=lidBottom+lidHeight;
      logoSurface={
        logoWidth:size.length*.46,
        logoHeight:baseHeight*.28,
        logoY:baseHeight*.54,
        logoZ:size.width/2+.025,
        topY:modelHeight+.02,
        topX:lidX,
        topZ:lidZ
      };
    }else if(productType==='tube'){
      const radius=size.length/2;
      const bodyHeight=Math.max(.35,size.height*.76);
      const lidHeight=Math.max(.18,size.height*.14);
      const lidGap=Math.max(.045,size.height*.035);
      addPaperMesh(new THREE.CylinderGeometry(radius,radius,bodyHeight,56,1,false),[0,bodyHeight/2,0]);
      addPaperMesh(new THREE.CylinderGeometry(radius*.94,radius*.94,.045,56),[0,.045,0]);

      const capGroup=new THREE.Group();
      const capX=size.length*.018;
      const capZ=-size.width*.025;
      const capY=bodyHeight+lidGap+lidHeight/2;
      capGroup.position.set(capX,capY,capZ);
      capGroup.rotation.x=-.22;
      capGroup.rotation.z=.1;
      modelRoot.add(capGroup);
      addPaperMesh(new THREE.CylinderGeometry(radius*1.035,radius*1.025,lidHeight,56,1,false),[0,0,0],capGroup);
      const capRim=addMesh(
        new THREE.TorusGeometry(radius*1.025,.018,8,56),
        new THREE.MeshPhysicalMaterial({color:'#d2b88f',roughness:.48,metalness:.12}),
        [0,lidHeight/2,0],
        capGroup
      );
      capRim.rotation.x=Math.PI/2;
      const pullCurve=new THREE.CatmullRomCurve3([
        new THREE.Vector3(-.1,lidHeight/2,0),
        new THREE.Vector3(-.13,lidHeight/2+.22,.015),
        new THREE.Vector3(-.08,lidHeight/2+.4,.015),
        new THREE.Vector3(.11,lidHeight/2+.46,.015),
        new THREE.Vector3(.28,lidHeight/2+.31,.015),
        new THREE.Vector3(.24,lidHeight/2+.035,0)
      ]);
      addMesh(
        new THREE.TubeGeometry(pullCurve,36,.032,8,false),
        new THREE.MeshPhysicalMaterial({color:'#e4d3b5',roughness:.7}),
        [0,0,0],
        capGroup
      );
      modelHeight=bodyHeight+lidGap+lidHeight+.035;
      logoSurface={
        logoWidth:radius*1.08,
        logoHeight:bodyHeight*.3,
        logoY:bodyHeight*.53,
        logoZ:radius+.018,
        topY:modelHeight+.02,
        topX:capX,
        topZ:capZ
      };
    }else if(productType==='label'){
      const shape=dieCutShape(size.length,size.width);
      const stickerDepth=Math.max(.035,size.height*5);
      const layerGap=.026;
      const stickerCount=4;
      for(let layer=0;layer<stickerCount;layer++){
        const topLayer=layer===stickerCount-1;
        const geometry=new THREE.ExtrudeGeometry(shape,{
          depth:stickerDepth,
          bevelEnabled:true,
          bevelSegments:3,
          steps:1,
          bevelSize:.012,
          bevelThickness:.008
        });
        const sideMaterial=new THREE.MeshPhysicalMaterial({color:'#95764f',roughness:.82});
        const faceMaterial=material.clone();
        if(topLayer)surfaceMaterials.push(faceMaterial);
        const xOffset=[.11,-.08,.055,0][layer];
        const zOffset=[-.08,.07,-.04,0][layer];
        const sticker=addMesh(
          geometry,
          [sideMaterial,faceMaterial],
          [xOffset,.025+layer*layerGap,zOffset]
        );
        sticker.rotation.x=-Math.PI/2;
      }
      const stickerTop=.025+(stickerCount-1)*layerGap+stickerDepth+.02;
      modelHeight=stickerTop+.025;
      logoSurface={
        logoWidth:size.length*.58,
        logoHeight:size.width*.48,
        logoY:stickerTop,
        logoZ:0,
        topY:stickerTop,
        topX:0,
        topZ:0
      };
    }else{
      const bagWall=Math.max(.035,Math.min(size.length,size.width)*.035);
      const frontZ=size.width/2-bagWall/2;
      const backZ=-size.width/2+bagWall/2;
      const sideDepth=size.width-2*bagWall;
      addPaperMesh(new THREE.BoxGeometry(size.length,size.height,bagWall),[0,size.height/2,frontZ]);
      addPaperMesh(new THREE.BoxGeometry(size.length,size.height,bagWall),[0,size.height/2,backZ]);
      addPaperMesh(new THREE.BoxGeometry(bagWall,size.height,sideDepth),[-size.length/2+bagWall/2,size.height/2,0]);
      addPaperMesh(new THREE.BoxGeometry(bagWall,size.height,sideDepth),[size.length/2-bagWall/2,size.height/2,0]);
      addPaperMesh(new THREE.BoxGeometry(size.length-2*bagWall,bagWall,sideDepth),[0,bagWall/2,0]);
      addMesh(
        new THREE.BoxGeometry(size.length-2*bagWall,.012,sideDepth),
        new THREE.MeshPhysicalMaterial({color:'#563b25',roughness:.96}),
        [0,bagWall+.01,0]
      );
      addPaperMesh(new THREE.BoxGeometry(size.length,bagWall*.7,bagWall*1.4),[0,size.height-bagWall*.35,frontZ]);
      addPaperMesh(new THREE.BoxGeometry(size.length,bagWall*.7,bagWall*1.4),[0,size.height-bagWall*.35,backZ]);
      addPaperMesh(new THREE.BoxGeometry(bagWall*1.4,bagWall*.7,sideDepth),[-size.length/2+bagWall*.35,size.height-bagWall*.35,0]);
      addPaperMesh(new THREE.BoxGeometry(bagWall*1.4,bagWall*.7,sideDepth),[size.length/2-bagWall*.35,size.height-bagWall*.35,0]);

      const foldZ=size.width/2+.008;
      [-1,1].forEach(side=>{
        const x=side*size.length*.34;
        addLine([[x,.08,foldZ],[x,size.height*.88,foldZ]],'#8f7759');
      });
      const windowWidth=size.length*.48;
      const windowHeight=size.height*.26;
      const windowY=size.height*.37;
      const windowZ=size.width/2+.014;
      const windowFrame=addMesh(
        new THREE.ShapeGeometry(roundedRectShape(windowWidth,windowHeight,Math.min(windowWidth,windowHeight)*.12)),
        new THREE.MeshPhysicalMaterial({color:'#805c35',roughness:.82,side:THREE.DoubleSide}),
        [0,windowY,windowZ]
      );
      windowFrame.castShadow=false;
      const windowFilm=addMesh(
        new THREE.PlaneGeometry(windowWidth*.88,windowHeight*.78),
        new THREE.MeshBasicMaterial({
          color:'#59432c',
          transparent:true,
          opacity:.52,
          side:THREE.DoubleSide,
          depthWrite:false,
          toneMapped:false
        }),
        [0,windowY,windowZ+.002]
      );
      windowFilm.castShadow=false;
      [-1,1].forEach(depthSide=>{
        const z=depthSide*size.width*.46;
        const rise=Math.max(.2,size.height*.2);
        const points=[
          new THREE.Vector3(-size.length*.22,size.height,z),
          new THREE.Vector3(-size.length*.22,size.height+rise*.55,z),
          new THREE.Vector3(-size.length*.13,size.height+rise,z),
          new THREE.Vector3(size.length*.13,size.height+rise,z),
          new THREE.Vector3(size.length*.22,size.height+rise*.55,z),
          new THREE.Vector3(size.length*.22,size.height,z)
        ];
        const curve=new THREE.CatmullRomCurve3(points);
        addMesh(new THREE.TubeGeometry(curve,36,.028,8,false),material);
      });
      logoSurface={
        logoWidth:size.length*.4,
        logoHeight:size.height*.14,
        logoY:size.height*.73,
        logoZ:size.width/2+.02,
        topY:size.height+.025,
        topX:0,
        topZ:0
      };
    }

    if(artworkUrl){
      loader.load(artworkUrl,texture=>{
        if(buildId!==generation||disposed){texture.dispose();return;}
        if('colorSpace' in texture)texture.colorSpace=THREE.SRGBColorSpace;
        else texture.encoding=THREE.sRGBEncoding;
        texture.anisotropy=renderer.capabilities.getMaxAnisotropy();
        surfaceMaterials.forEach(surfaceMaterial=>{
          surfaceMaterial.map=texture;
          surfaceMaterial.color.set('#ffffff');
          surfaceMaterial.needsUpdate=true;
        });
      },undefined,()=>{
        if(buildId===generation)dispatchPreviewError('Không thể tải ảnh thiết kế nền vào mô hình 3D.');
      });
    }

    const groundShadow=new THREE.Mesh(
      new THREE.CircleGeometry(Math.max(size.length,size.width)*.72,48),
      new THREE.MeshBasicMaterial({color:'#71896f',transparent:true,opacity:.075,depthWrite:false})
    );
    groundShadow.rotation.x=-Math.PI/2;
    groundShadow.position.y=.002;
    groundShadow.scale.set(1,.6,1);
    modelRoot.add(groundShadow);

    function addLogoPlane(url,width,height,x,y,placement='FRONT',z=logoSurface.logoZ){
      loader.load(url,texture=>{
        if(buildId!==generation||disposed){texture.dispose();return;}
        if('colorSpace' in texture)texture.colorSpace=THREE.SRGBColorSpace;
        else texture.encoding=THREE.sRGBEncoding;
        texture.anisotropy=renderer.capabilities.getMaxAnisotropy();
        const logo=new THREE.Mesh(
          new THREE.PlaneGeometry(width,height),
          new THREE.MeshBasicMaterial({map:texture,transparent:true,side:THREE.DoubleSide,depthWrite:false,toneMapped:false})
        );
        const horizontal=placement==='TOP_LID'||productType==='label';
        logo.position.set(horizontal?logoSurface.topX:x,y,horizontal?logoSurface.topZ:z);
        if(horizontal)logo.rotation.x=-Math.PI/2;
        modelRoot.add(logo);
      },undefined,()=>{
        if(buildId===generation)dispatchPreviewError('Không thể tải logo vào mô hình 3D.');
      });
    }
    if(logoUrl){
      if(logoPlacement==='TOP_LID'){
        addLogoPlane(logoUrl,size.length*.48,size.width*.48,logoSurface.topX,logoSurface.topY,'TOP_LID',logoSurface.topZ);
      }else{
        addLogoPlane(logoUrl,logoSurface.logoWidth,logoSurface.logoHeight,0,logoSurface.logoY);
      }
    }
    if(!hideEpackMark){
      const canvas=document.createElement('canvas');
      canvas.width=512;
      canvas.height=96;
      const context=canvas.getContext('2d');
      context.fillStyle='rgba(255,255,255,0.88)';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.fillStyle='#1B4332';
      context.font='600 42px Arial, sans-serif';
      context.textAlign='center';
      context.textBaseline='middle';
      context.fillText('Powered by E-PACK',canvas.width/2,canvas.height/2);
      const labelTexture=new THREE.CanvasTexture(canvas);
      if('colorSpace' in labelTexture)labelTexture.colorSpace=THREE.SRGBColorSpace;
      else labelTexture.encoding=THREE.sRGBEncoding;
      const label=new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(.9,size.length*.72),.17),
        new THREE.MeshBasicMaterial({map:labelTexture,transparent:true,side:THREE.DoubleSide,toneMapped:false})
      );
      label.position.set(0,-.008,0);
      label.rotation.x=Math.PI/2;
      modelRoot.add(label);
    }
  }

  function update3DModel(productType,dimensions,materialName,artworkUrl,logoUrl,logoPlacement,hideEpackMark){
    if(disposed)return;
    const productTypeChanged=currentProductType!==productType;
    buildModel(productType,dimensions,materialName,artworkUrl,logoUrl,logoPlacement,hideEpackMark);
    currentProductType=productType;
    if(productTypeChanged)resetView();
    controls.target.y=modelTargetY();
    controls.update();
  }

  function animate(){
    if(disposed||!visible)return;
    controls.update();
    renderer.render(scene,camera);
  }

  const observer=new ResizeObserver(resize);
  observer.observe(container);
  resize();
  resetView();

  const viewer={
    update3DModel,
    resetView,
    setActive(isActive){
      visible=Boolean(isActive);
      renderer.setAnimationLoop(visible?animate:null);
      if(visible){resize();controls.update();renderer.render(scene,camera);}
    },
    dispose(){
      disposed=true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      clearModel();
      floor.geometry.dispose();
      floor.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
  activeViewer=viewer;
  window.addEventListener('pagehide',viewer.dispose,{once:true});
  return viewer;
}

function update3DModel(productType,dimensions,material,artworkUrl,logoUrl,logoPlacement,hideEpackMark){
  activeViewer?.update3DModel(productType,dimensions,material,artworkUrl,logoUrl,logoPlacement,hideEpackMark);
}

function reset3DView(){
  activeViewer?.resetView();
}

window.EPackPreview3D={init3DViewer,update3DModel,reset3DView};
