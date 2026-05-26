'use client';
import { useGLTF } from '@react-three/drei';
import { useEffect } from 'react';

export default function TestGLTFLoader() {
  console.log('TestGLTFLoader: Component rendered');
  
  useEffect(() => {
    console.log('TestGLTFLoader: Attempting to load model...');
    try {
      // Try loading with encoded path
      fetch('/models/House%20Project.gltf')
        .then(response => {
          console.log('Fetch response status:', response.status);
          console.log('Fetch response ok:', response.ok);
          return response.text();
        })
        .then(text => {
          console.log('GLTF file size:', text.length);
          console.log('First 200 chars:', text.substring(0, 200));
        })
        .catch(error => {
          console.error('Fetch error:', error);
        });
    } catch (error) {
      console.error('General error:', error);
    }
  }, []);

  // Try useGLTF hook
  let gltf;
  try {
    console.log('TestGLTFLoader: Calling useGLTF...');
    gltf = useGLTF('/models/House%20Project.gltf');
    console.log('TestGLTFLoader: GLTF loaded successfully:', gltf);
  } catch (error) {
    console.error('TestGLTFLoader: useGLTF error:', error);
    gltf = null;
  }

  return (
    <group>
      <mesh>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="red" />
      </mesh>
      {gltf && gltf.scene && (
        <primitive object={gltf.scene.clone()} />
      )}
    </group>
  );
}
