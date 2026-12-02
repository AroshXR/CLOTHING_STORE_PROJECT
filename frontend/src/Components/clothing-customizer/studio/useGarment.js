import { useEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import axios from 'axios';
import { mediaUrl, isApiMedia } from '../../../config/api';
import { useAuth } from '../../../AuthGuard/authGuard';
import { PANELS } from './design';
import { garmentPanels } from './garments';
import { createGarmentMeshes } from './garmentGeometry';
import { paintPanel, panelGeometry, panelMask, panelSize } from './paint';

const parts = { Object_6: 'trim', Object_8: 'trim', ChestDesignFace: 'front', Object_10: 'front', Object_11: 'front', Object_12: 'front', Object_14: 'back', Object_15: 'back', Object_16: 'back', Object_18: 'leftSleeve', Object_20: 'rightSleeve' };
function useArtwork(design) {
  const { token } = useAuth();
  const signature = JSON.stringify([...new Set(design.placedDesigns.map(layer => layer.preview))].sort());
  const isEmpty = signature === '[]';
  const [state, setState] = useState({ signature: '[]', images: {}, error: '', loading: false });
  useEffect(() => {
    if (isEmpty) {
      setState(prev => (prev.signature === '[]' && !prev.loading ? prev : { signature: '[]', images: {}, loading: false, error: '' }));
      return undefined;
    }
    const controller = new AbortController(), objects = [];
    let cancelled = false;
    setState({ signature, images: {}, loading: true, error: '' });
    Promise.all(JSON.parse(signature).map(async source => {
      let url = mediaUrl(source);
      if (isApiMedia(url)) {
        const response = await axios.get(url, { responseType: 'blob', signal: controller.signal, headers: token ? { Authorization: 'Bearer ' + token } : {} });
        if (cancelled) throw new Error('Cancelled');
        url = URL.createObjectURL(response.data); objects.push(url);
      }
      const img = new Image(); img.crossOrigin = 'anonymous';
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('Artwork could not be loaded. Sign in again if this is a private upload.')); img.src = url; });
      return [source, img];
    })).then(entries => { if (!cancelled) setState({ signature, images: Object.fromEntries(entries), loading: false, error: '' }); })
      .catch(error => { if (!cancelled) setState({ signature, images: {}, loading: false, error: error.message || 'Artwork could not be loaded.' }); });
    return () => { cancelled = true; controller.abort(); objects.forEach(url => URL.revokeObjectURL(url)); };
  }, [signature, isEmpty, token]);
  if (isEmpty) return state.signature === '[]' ? state : { signature: '[]', images: {}, loading: false, error: '' };
  return state.signature === signature ? state : { images: {}, loading: true, error: '' };
}
export function useGarment(design) {
  const { nodes } = useGLTF('/models/t_shirt.glb');
  const legacy = design.clothingType === 'tshirt';
  const panels = useMemo(() => PANELS.filter(panel => garmentPanels(design.clothingType).includes(panel.id)), [design.clothingType]);
  const meshes = useMemo(() => legacy ? Object.entries(parts).filter(([name]) => nodes[name]?.geometry).map(([name, panel]) => ({ name, panel, geometry: panel === 'trim' ? nodes[name].geometry.clone() : panelGeometry(nodes[name].geometry, panel), fabric: panel === 'trim' ? 'rib' : 'jersey', castShadow: !['Object_11', 'Object_15'].includes(name), receiveShadow: !['Object_11', 'Object_15'].includes(name) })) : createGarmentMeshes(design.clothingType, { nodes, sleeveLength: design.sleeveLength }), [nodes, legacy, design.clothingType, design.sleeveLength]);
  const framing = useMemo(() => {
    const bounds = new THREE.Box3();
    meshes.forEach(({ geometry }) => { geometry.computeBoundingBox(); bounds.union(geometry.boundingBox); });
    if (legacy) {
      bounds.translate(new THREE.Vector3(0, -1.287, 0));
      bounds.min.multiplyScalar(2); bounds.max.multiplyScalar(2);
    }
    const detailFraming = {};
    for (const panel of ['hood', 'brim', 'band']) {
      const panelBounds = new THREE.Box3();
      meshes.filter(mesh => mesh.panel === panel).forEach(({ geometry }) => panelBounds.union(geometry.boundingBox));
      if (!panelBounds.isEmpty()) detailFraming[panel] = { center: panelBounds.getCenter(new THREE.Vector3()).toArray(), size: panelBounds.getSize(new THREE.Vector3()).toArray() };
    }
    return { center: bounds.getCenter(new THREE.Vector3()).toArray(), size: bounds.getSize(new THREE.Vector3()).toArray(),
      ...detailFraming };
  }, [meshes, legacy]);
  const masks = useMemo(() => Object.fromEntries(panels.map(panel => [panel.id, panelMask(meshes, panel.id, design.clothingType)])), [meshes, panels, design.clothingType]);
  const artwork = useArtwork(design);
  const { canvases, textures } = useMemo(() => {
    const nextCanvases = {};
    const nextTextures = {};
    for (const panel of panels) {
      const canvas = document.createElement('canvas');
      const dimensions = panelSize(panel.id, design.clothingType);
      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      const texture = new THREE.CanvasTexture(canvas);
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      nextCanvases[panel.id] = canvas;
      nextTextures[panel.id] = texture;
    }
    return { canvases: nextCanvases, textures: nextTextures };
  }, [panels, design.clothingType]);
  const [version, setVersion] = useState(0);
  const prevPanelState = useRef({});
  const pendingDispose = useRef(new WeakMap());
  useEffect(() => {
    let changed = false;
    for (const panel of panels) {
      const id = panel.id;
      const placed = design.placedDesigns.filter(layer => layer.side === id);
      const key = JSON.stringify({
        bg: design.panelColors[id] || design.color,
        trim: id.includes('Sleeve') ? design.trimColor : '',
        placed,
        lettering: design.lettering.filter(layer => layer.side === id),
        loading: placed.length > 0 ? artwork.loading : false
      });
      const prev = prevPanelState.current[id];
      const artworkChanged = placed.length > 0 && prev?.images !== artwork.images;
      if (!prev || prev.key !== key || artworkChanged || prev.canvas !== canvases[id]) {
        prevPanelState.current[id] = { key, images: artwork.images, canvas: canvases[id] };
        paintPanel(id, design, artwork.images, canvases[id]);
        textures[id].needsUpdate = true;
        changed = true;
      }
    }
    if (changed) setVersion(v => v + 1);
  }, [design, artwork.images, artwork.loading, canvases, textures, panels]);
  useEffect(() => {
    const disposeMap = pendingDispose.current;
    const timer = disposeMap.get(textures);
    if (timer) {
      clearTimeout(timer);
      disposeMap.delete(textures);
    }
    return () => {
      disposeMap.set(textures, setTimeout(() => {
        disposeMap.delete(textures);
        Object.values(textures).forEach(texture => texture.dispose());
      }, 0));
    };
  }, [textures]);
  useEffect(() => {
    const disposeMap = pendingDispose.current;
    const timer = disposeMap.get(meshes);
    if (timer) {
      clearTimeout(timer);
      disposeMap.delete(meshes);
    }
    return () => {
      disposeMap.set(meshes, setTimeout(() => {
        disposeMap.delete(meshes);
        meshes.forEach(mesh => mesh.geometry.dispose());
      }, 0));
    };
  }, [meshes]);
  return { meshes, masks, canvases, textures, framing, version, clothingType: design.clothingType, panelColors: design.panelColors, scale: legacy ? 2 : 1, offset: legacy ? [0, -1.287, 0] : [0, 0, 0], trimColor: design.trimColor, loading: artwork.loading, error: artwork.error };
}
useGLTF.preload('/models/t_shirt.glb');
