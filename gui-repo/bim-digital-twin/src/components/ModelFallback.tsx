export default function ModelFallback() {
  return (
    <group>
      {/* Fallback: Simple building representation */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[2, 3, 2]} />
        <meshStandardMaterial color="#8B5CF6" />
      </mesh>
      <mesh position={[0, 2, 0]}>
        <coneGeometry args={[1.5, 1, 4]} />
        <meshStandardMaterial color="#EF4444" />
      </mesh>
      <mesh position={[0, -3, 0]}>
        <boxGeometry args={[3, 0.5, 3]} />
        <meshStandardMaterial color="#10B981" />
      </mesh>
      {/* Add indicator that this is a fallback */}
      <mesh position={[0, -4.5, 0]}>
        <planeGeometry args={[6, 1]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.8} />
      </mesh>
    </group>
  );
}
