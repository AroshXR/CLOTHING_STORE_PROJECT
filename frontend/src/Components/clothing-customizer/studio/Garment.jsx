import React, { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, DoubleSide } from 'three';
import { createFabricTextures } from './fabricTextures';
export default function Garment({ resources, scale = resources.scale, position = [0, 0, 0], ...props }) {
  const { invalidate } = useThree();
  const fabrics = useMemo(createFabricTextures, []), pending = useRef();
  useEffect(() => {
    clearTimeout(pending.current);
    return () => { pending.current = setTimeout(() => Object.values(fabrics).forEach(texture => texture.dispose()), 0); };
  }, [fabrics]);
  useEffect(() => {
    invalidate();
  }, [invalidate, resources.version, resources.trimColor, resources.meshes]);
  return <group {...props} scale={scale} position={position} dispose={null}><group position={resources.offset}>
    {resources.meshes.map(mesh => {
      const printed = !!resources.textures[mesh.panel];
      const material = mesh.material || 'fabric';
      const hardware = material === 'metal';
      const fabric = mesh.fabric || (material === 'rib' ? 'rib' : resources.clothingType === 'hoodie' ? 'fleece' : ['cap', 'bucket-hat', 'shirt', 'shorts'].includes(resources.clothingType) ? 'woven' : 'jersey');
      const color = new Color(printed ? '#ffffff' : resources.panelColors?.[mesh.colorPanel] || resources.trimColor);
      color.multiplyScalar(mesh.shade ?? (material === 'lining' ? .82 : material === 'stitch' ? .88 : 1));
      if (hardware) color.set('#b7b9ba');
      return <mesh key={mesh.name} geometry={mesh.geometry} castShadow={mesh.castShadow !== false} receiveShadow={mesh.receiveShadow !== false}>
        <meshPhysicalMaterial map={resources.textures[mesh.panel] || null} color={color}
          bumpMap={hardware || material === 'button' || material === 'stitch' ? null : fabrics[fabric] || fabrics.woven}
          bumpScale={fabric === 'rib' ? .00065 : .0003}
          roughness={hardware ? .38 : material === 'button' ? .48 : .94} metalness={hardware ? .7 : 0}
          sheen={hardware ? 0 : material === 'button' ? .08 : .3} sheenRoughness={.92} sheenColor="#ffffff" side={DoubleSide} />
      </mesh>;
    })}
  </group></group>;
}
