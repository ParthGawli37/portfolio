import { Suspense, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ExperienceEntry } from "../types/portfolio";

interface NodeProps {
  entry: ExperienceEntry;
  position: [number, number, number];
  onSelect: (entry: ExperienceEntry) => void;
}

function PipelineNode({ entry, position, onSelect }: NodeProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((state) => {
    if (!meshRef.current) return;
    const targetScale = hovered ? 1.35 : 1;
    meshRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.15);
    meshRef.current.position.y = position[1] + Math.sin(state.clock.elapsedTime + position[0]) * 0.08;
  });

  return (
    <group position={position}>
      <mesh
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(entry);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
      >
        <sphereGeometry args={[0.32, 32, 32]} />
        <meshStandardMaterial
          color={entry.color}
          emissive={entry.color}
          emissiveIntensity={hovered ? 1.4 : 0.6}
          roughness={0.3}
          metalness={0.2}
        />
      </mesh>
      <pointLight color={entry.color} intensity={hovered ? 3 : 1.2} distance={3} />

      <Html center distanceFactor={8} position={[0, -0.7, 0]} occlude>
        <div
          className="font-mono text-[11px] whitespace-nowrap px-2 py-1 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text)] select-none"
          style={{ opacity: hovered ? 1 : 0.85 }}
        >
          {entry.startDate} · {entry.title}
        </div>
      </Html>
    </group>
  );
}

function PipelineLine({ points }: { points: [number, number, number][] }) {
  return <Line points={points} color="#232838" lineWidth={2} />;
}

function Scene({ entries, onSelect }: { entries: ExperienceEntry[]; onSelect: (e: ExperienceEntry) => void }) {
  const spacing = 2.6;
  const positions = useMemo<[number, number, number][]>(
    () => entries.map((_, i) => [i * spacing - ((entries.length - 1) * spacing) / 2, 0, 0]),
    [entries, spacing]
  );

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={0.6} />
      <PipelineLine points={positions} />
      {entries.map((entry, i) => (
        <PipelineNode key={entry.id} entry={entry} position={positions[i]} onSelect={onSelect} />
      ))}
      <OrbitControls
        enablePan={false}
        enableZoom={true}
        minDistance={3}
        maxDistance={10}
        maxPolarAngle={Math.PI / 1.7}
        minPolarAngle={Math.PI / 3}
      />
    </>
  );
}

interface Props {
  entries: ExperienceEntry[];
  onSelect: (entry: ExperienceEntry) => void;
}

export default function Experience3DScene({ entries, onSelect }: Props) {
  return (
    <div className="h-[420px] md:h-[480px] rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
      <Canvas camera={{ position: [0, 1.4, 6], fov: 45 }} dpr={[1, 1.5]}>
        <Suspense fallback={null}>
          <Scene entries={entries} onSelect={onSelect} />
        </Suspense>
      </Canvas>
    </div>
  );
}
