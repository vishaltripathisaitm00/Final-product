'use client';
import { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface BIMModelViewerProps {
  modelPath: string;
}

export default function BIMModelViewer({ modelPath }: BIMModelViewerProps) {
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [meshGroup, setMeshGroup] = useState<THREE.Group | null>(null);
  
  // Callback ref that gets called when the group is mounted
  const meshRefCallback = (group: THREE.Group | null) => {
    console.log('meshRefCallback called with:', group);
    setMeshGroup(group);
  };
  
  useEffect(() => {
    console.log('BIMModelViewer useEffect triggered');
    console.log('meshGroup:', meshGroup);
    console.log('modelPath:', modelPath);
    
    if (!meshGroup) {
      console.log('meshGroup is null, waiting...');
      return;
    }
      
    // Clear any existing models
    meshGroup.clear();
    
    // Create a direct THREE.js GLTF loader (bypasses react-three-fiber caching)
    const loader = new GLTFLoader();
    const encodedPath = `/models/${modelPath.replace(/ /g, '%20')}`;
    
    console.log('Starting to load model from:', encodedPath);
    setLoadingProgress(0);
    setModelLoaded(false);
    
    loader.load(
      encodedPath,
      // onLoad
      (gltf) => {
        console.log('Model loaded successfully:', gltf);
        
        if (!meshGroup) return;
        
        const model = gltf.scene;
        
        // Simplify the model aggressively
        model.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            // Replace complex materials with basic materials
            child.material = new THREE.MeshBasicMaterial({ 
              color: child.material?.color || 0x8B5CF6,
              transparent: false,
              opacity: 1
            });
            
            // Disable all performance-heavy features
            child.castShadow = false;
            child.receiveShadow = false;
            child.frustumCulled = false;
          }
        });
        
        // Scale and position the model
        const bbox = new THREE.Box3().setFromObject(model);
        const size = bbox.getSize(new THREE.Vector3());
        const center = bbox.getCenter(new THREE.Vector3());
        
        // Center the model
        model.position.sub(center);
        
        // Scale to fit
        const maxDim = Math.max(size.x, size.y, size.z);
        if (maxDim > 0) {
          const scale = 4 / maxDim;
          model.scale.setScalar(scale);
        }
        
        // Add to scene
        meshGroup.add(model);
        setModelLoaded(true);
        setLoadingProgress(100);
        
        console.log('Model added to scene successfully');
      },
      // onProgress
      (progress) => {
        const percent = (progress.loaded / progress.total) * 100;
        setLoadingProgress(percent);
        console.log('Loading progress:', percent + '%');
      },
      // onError
      (error) => {
        console.error('Error loading model:', error);
        
        // Create a fallback building if model fails to load
        if (meshGroup) {
          const fallbackGroup = new THREE.Group();
          
          // Main building
          const buildingGeometry = new THREE.BoxGeometry(2, 3, 2);
          const buildingMaterial = new THREE.MeshBasicMaterial({ color: 0x8B5CF6 });
          const building = new THREE.Mesh(buildingGeometry, buildingMaterial);
          building.position.set(0, 0, 0);
          
          // Roof
          const roofGeometry = new THREE.ConeGeometry(1.5, 1, 4);
          const roofMaterial = new THREE.MeshBasicMaterial({ color: 0xEF4444 });
          const roof = new THREE.Mesh(roofGeometry, roofMaterial);
          roof.position.set(0, 2, 0);
          
          // Base
          const baseGeometry = new THREE.BoxGeometry(3, 0.5, 3);
          const baseMaterial = new THREE.MeshBasicMaterial({ color: 0x10B981 });
          const base = new THREE.Mesh(baseGeometry, baseMaterial);
          base.position.set(0, -1.75, 0);
          
          fallbackGroup.add(building, roof, base);
          meshGroup.add(fallbackGroup);
          
          setModelLoaded(true);
          console.log('Fallback model created');
        }
      }
    );
  }, [meshGroup, modelPath]);
  
  // Show loading progress
  if (!modelLoaded && loadingProgress < 100) {
    return (
      <group>
        <mesh>
          <boxGeometry args={[0.1, 0.1, 0.1]} />
          <meshBasicMaterial color="blue" />
        </mesh>
      </group>
    );
  }
  
  return <group ref={meshRefCallback} />;
}
