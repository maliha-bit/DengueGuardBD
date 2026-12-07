import { useEffect, useRef } from 'react';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';

const AUTO_ROTATE_SPEED = 0.45; // radians/second
const DRAG_ROTATE_SPEED = 0.01;
const MAX_PITCH = 0.6;
const CLICK_THRESHOLD_PX = 6;

/** Built entirely from primitive geometry — no model files, no textures. */
function Mosquito({ onActivate }: { onActivate: () => void }) {
  const group = useRef<THREE.Group>(null);
  const wingLeft = useRef<THREE.Mesh>(null);
  const wingRight = useRef<THREE.Mesh>(null);
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const dragDistance = useRef(0);

  // Global listeners so the drag keeps tracking even once the pointer leaves the mosquito mesh.
  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      if (!dragging.current || !group.current) return;
      const dx = event.clientX - lastPointer.current.x;
      const dy = event.clientY - lastPointer.current.y;
      dragDistance.current += Math.abs(dx) + Math.abs(dy);
      group.current.rotation.y += dx * DRAG_ROTATE_SPEED;
      group.current.rotation.x = Math.max(
        -MAX_PITCH,
        Math.min(MAX_PITCH, group.current.rotation.x + dy * DRAG_ROTATE_SPEED),
      );
      lastPointer.current = { x: event.clientX, y: event.clientY };
    }
    function onPointerUp() {
      if (!dragging.current) return;
      dragging.current = false;
      if (dragDistance.current < CLICK_THRESHOLD_PX) onActivate();
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [onActivate]);

  function handlePointerDown(event: ThreeEvent<PointerEvent>) {
    event.stopPropagation();
    dragging.current = true;
    dragDistance.current = 0;
    lastPointer.current = { x: event.clientX, y: event.clientY };
  }

  useFrame((state, delta) => {
    if (group.current && !dragging.current) {
      group.current.rotation.y += delta * AUTO_ROTATE_SPEED;
    }
    const flap = Math.sin(state.clock.elapsedTime * 9) * 0.5 + 0.15;
    if (wingLeft.current) wingLeft.current.rotation.z = flap;
    if (wingRight.current) wingRight.current.rotation.z = -flap;
  });

  const legZOffsets = [-0.3, 0, 0.3];

  return (
    <group ref={group} onPointerDown={handlePointerDown}>
      {/* Body */}
      <mesh position={[0, 0, -0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.32, 0.9, 4, 12]} />
        <meshStandardMaterial color="#1C1C1E" roughness={0.6} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 0.05, 0.62]}>
        <sphereGeometry args={[0.26, 16, 16]} />
        <meshStandardMaterial color="#1C1C1E" roughness={0.6} />
      </mesh>
      {/* Eyes */}
      <mesh position={[0.14, 0.08, 0.82]}>
        <sphereGeometry args={[0.06, 8, 8]} />
        <meshStandardMaterial color="#D9F26B" emissive="#9FBE3F" emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[-0.14, 0.08, 0.82]}>
        <sphereGeometry args={[0.06, 8, 8]} />
        <meshStandardMaterial color="#D9F26B" emissive="#9FBE3F" emissiveIntensity={0.4} />
      </mesh>
      {/* Proboscis */}
      <mesh position={[0, -0.08, 1.2]} rotation={[Math.PI / 2 + 0.2, 0, 0]}>
        <cylinderGeometry args={[0.015, 0.045, 0.85, 8]} />
        <meshStandardMaterial color="#111111" roughness={0.5} />
      </mesh>
      {/* Legs: 3 pairs, angled out and back */}
      {legZOffsets.map((z) => (
        <group key={z}>
          <mesh position={[0.3, -0.22, z]} rotation={[0, 0, -0.95]}>
            <cylinderGeometry args={[0.018, 0.018, 0.85, 6]} />
            <meshStandardMaterial color="#111111" roughness={0.7} />
          </mesh>
          <mesh position={[-0.3, -0.22, z]} rotation={[0, 0, 0.95]}>
            <cylinderGeometry args={[0.018, 0.018, 0.85, 6]} />
            <meshStandardMaterial color="#111111" roughness={0.7} />
          </mesh>
        </group>
      ))}
      {/* Wings: translucent, hinged at the thorax, gently flapping */}
      <group position={[0.1, 0.2, -0.15]}>
        <mesh ref={wingLeft} position={[0.36, 0, 0]} rotation={[0, 0.3, 0]}>
          <planeGeometry args={[0.85, 0.4]} />
          <meshStandardMaterial
            color="#B9A8F5"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
            roughness={0.3}
          />
        </mesh>
      </group>
      <group position={[-0.1, 0.2, -0.15]}>
        <mesh ref={wingRight} position={[-0.36, 0, 0]} rotation={[0, -0.3, 0]}>
          <planeGeometry args={[0.85, 0.4]} />
          <meshStandardMaterial
            color="#B9A8F5"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
            roughness={0.3}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * The intro's 3D stage: a slowly auto-rotating mosquito, built from primitives, that can be
 * dragged (mouse or touch) and tapped/clicked to continue. Decorative: screen readers get a
 * single hidden label instead of the canvas itself.
 */
export function MosquitoScene({ onActivate, label }: { onActivate: () => void; label: string }) {
  return (
    <div className="relative h-64 w-64 select-none sm:h-80 sm:w-80">
      <Canvas
        aria-hidden="true"
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.35, 3.1], fov: 42 }}
        style={{ touchAction: 'none', cursor: 'grab' }}
      >
        <ambientLight intensity={0.7} />
        <directionalLight position={[2, 3, 4]} intensity={1.1} />
        <directionalLight position={[-2, -1, -2]} intensity={0.35} color="#B9A8F5" />
        <Mosquito onActivate={onActivate} />
      </Canvas>
      <span className="sr-only">{label}</span>
    </div>
  );
}
