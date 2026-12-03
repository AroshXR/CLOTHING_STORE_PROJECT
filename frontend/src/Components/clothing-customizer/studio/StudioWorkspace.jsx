import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Vector3 } from 'three';
import { Download, RotateCcw } from 'lucide-react';
import { useGarment } from './useGarment';
import Garment from './Garment';
import PrintLayout from './PrintLayout';
import { panelLabel } from './design';
function Camera({ view, reset, framing, clothingType }) {
  const { camera, size } = useThree();
  const controls = useRef();
  useEffect(() => {
    const hat = ['cap', 'bucket-hat'].includes(clothingType), elevation = hat ? .8 : clothingType === 'shirt' ? .65 : .2;
    const focus = framing[view] || framing;
    const direction = new Vector3(...(view === 'brim' ? [0, 3.3, 1.8] : view === 'band' ? [2.4, .7, 3] : view === 'hood' ? [1.8, .35, -3] : view === 'back' ? [0, elevation, -3] : view === 'angle' ? [2.1, hat ? .95 : clothingType === 'shirt' ? .85 : .5, 2.8] : view === 'leftSleeve' ? [3, .2, .3] : view === 'rightSleeve' ? [-3, .2, .3] : [0, elevation, 3])).normalize();
    const [width, height, depth] = focus.size;
    const horizontal = view === 'brim' ? width : width * Math.abs(direction.z) + depth * Math.abs(direction.x);
    const vertical = view === 'brim' ? height * Math.abs(direction.z) + depth * Math.abs(direction.y) : height;
    const distance = Math.max(vertical, horizontal / (size.width / size.height)) / (2 * Math.tan(camera.fov * Math.PI / 360)) * 1.15 + depth / 2;
    const target = new Vector3(...focus.center);
    camera.position.copy(target).addScaledVector(direction, distance);
    controls.current?.target.copy(target); controls.current?.update();
  }, [view, reset, camera, framing, clothingType, size.width, size.height]);
  return <OrbitControls ref={controls} makeDefault enablePan={false} minDistance={.8} maxDistance={8} minPolarAngle={.45} maxPolarAngle={2.6} />;
}
export default function StudioWorkspace({ design, panel, selected, onMove, onEnd, viewMode, readOnly = false }) {
  const resources = useGarment(design), renderer = useRef();
  const [cameraView, setCameraView] = useState(panel), [reset, setReset] = useState(0), [downloadError, setDownloadError] = useState('');
  useEffect(() => setCameraView(panel), [panel]);
  function download() {
    try {
      const link = document.createElement('a'); link.download = (design.nickname.trim().replace(/[^a-z0-9-]/gi, '-').slice(0, 50) || 'my-' + design.clothingType) + '-preview.png';
      link.href = renderer.current.domElement.toDataURL('image/png'); link.click(); setDownloadError('');
    } catch (_) { setDownloadError('Preview download is unavailable. Try again after the artwork has loaded.'); }
  }
  return <section className="studio-workspace" aria-label={readOnly ? 'Ordered item 3D preview' : 'Live design preview'}>
    <div className="studio-workspace-tools"><div className="studio-segment" aria-label="Camera view">{(['hood','brim','band'].includes(panel) ? [panel,'front','back','angle'] : ['front','back','angle']).map(view => <button key={view} aria-pressed={cameraView === view} onClick={() => { setCameraView(view); setReset(value => value + 1); }}>{['hood','brim','band'].includes(view) ? panelLabel(view) + ' view' : view === 'angle' ? '3/4 view' : view === 'front' ? 'Front view' : 'Back view'}</button>)}</div>
      <div className="studio-tool-actions"><button title="Reset camera" aria-label="Reset camera" onClick={() => setReset(value => value + 1)}><RotateCcw size={16} /></button><button onClick={download} disabled={resources.loading || !!resources.error || viewMode === 'layout'}><Download size={16} /> Save preview</button></div>
    </div>
    <div className={'studio-views studio-views--' + viewMode}>
      <div className="studio-model-view"><div className="studio-stage-label"><span className="studio-dot" />Live 3D</div>
        <Canvas shadows frameloop="demand" camera={{ position: [0, .05, 3], fov: 38 }} dpr={[1, 1.5]} gl={{ antialias: true, preserveDrawingBuffer: true }} onCreated={({ gl }) => { renderer.current = gl; }}>
          <ambientLight intensity={.2} /><hemisphereLight args={['#ffffff', '#878e96', .45]} />
          <directionalLight position={[-3, 4, 5]} intensity={2.2} castShadow shadow-mapSize={[2048,2048]} shadow-normalBias={.002} shadow-bias={-.0001} shadow-camera-left={-2} shadow-camera-right={2} shadow-camera-top={2} shadow-camera-bottom={-2} shadow-camera-near={.1} shadow-camera-far={12} />
          <directionalLight position={[4, 1, 3]} intensity={.3} /><directionalLight position={[1, 3, -4]} intensity={.7} />
          <Garment resources={resources} /><Camera view={cameraView} reset={reset} framing={resources.framing} clothingType={design.clothingType} />
        </Canvas><p className="studio-stage-hint">Drag to rotate · Scroll to zoom</p>
      </div>
      {!readOnly && <PrintLayout resources={resources} panel={panel} selected={selected} onMove={onMove} onEnd={onEnd} />}
    </div>
    {resources.loading && <p className="studio-preview-status" role="status">Loading artwork…</p>}
    {(resources.error || downloadError) && <p className="studio-error" role="alert">{resources.error || downloadError}</p>}
    <div className="studio-preview-footer"><span>One design, every angle.</span><span>Preview colours and placement may vary in production.</span></div>
  </section>;
}
