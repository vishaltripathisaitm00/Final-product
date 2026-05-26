'use client';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF, Environment } from '@react-three/drei';
import { Suspense, useState } from 'react';
import { Building, Cpu, Database, Gauge, Users, Zap, Settings, BarChart3 } from 'lucide-react';
import BIMModelViewer from './BIMModelViewer';
import TestGLTFLoader from './TestGLTFLoader';
import DashboardPanel from './DashboardPanel';
import MetricsCard from './MetricsCard';
import SystemStatus from './SystemStatus';
import ErrorBoundary from './ErrorBoundary';
import ModelFallback from './ModelFallback';
import CSS3DFallback from './CSS3DFallback';

export default function BIMDashboard() {
  const [selectedModel, setSelectedModel] = useState<string>('House Project.gltf');
  const [activeTab, setActiveTab] = useState<string>('overview');

  const metrics = [
    { title: 'Total Components', value: '1,247', icon: Building, change: '+12%' },
    { title: 'Active Sensors', value: '89', icon: Cpu, change: '+5%' },
    { title: 'Data Points', value: '45.2K', icon: Database, change: '+18%' },
    { title: 'System Health', value: '98.5%', icon: Gauge, change: '+2%' },
  ];

  const tabItems = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'sensors', label: 'Sensors', icon: Cpu },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'energy', label: 'Energy', icon: Zap },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Left side - 3D Model Viewer (30%) */}
      <div className="w-[30%] bg-white border-r border-gray-200 flex flex-col">
        <div className="p-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-800">BIM Digital Twin</h2>
          <p className="text-sm text-gray-600">3D Model Viewer</p>
        </div>
        
        <div className="flex-1 relative">
          <ErrorBoundary fallback={<CSS3DFallback />}>
            <Suspense fallback={
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                  <p className="text-gray-600">Loading 3D Model...</p>
                </div>
              </div>
            }>
              <Canvas 
                camera={{ position: [6, 6, 6], fov: 50 }}
                style={{ background: '#f0f0f0' }}
                onCreated={() => console.log('Canvas ready')}
              >
                <ambientLight intensity={0.4} />
                <directionalLight position={[5, 5, 5]} intensity={0.5} castShadow={false} />
                <OrbitControls 
                  enableZoom={true} 
                  enablePan={true} 
                  enableRotate={true}
                  zoomSpeed={0.5}
                  panSpeed={0.5}
                  rotateSpeed={0.3}
                  minDistance={2}
                  maxDistance={20}
                  enableDamping={true}
                  dampingFactor={0.1}
                  target={[0, 0, 0]}
                />
                <BIMModelViewer modelPath={selectedModel} />
              </Canvas>
            </Suspense>
          </ErrorBoundary>
        </div>

        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700">Model Selection:</label>
            <select 
              value={selectedModel} 
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="House Project.gltf">House Project</option>
            </select>
          </div>
        </div>
      </div>

      {/* Right side - Dashboard (70%) */}
      <div className="w-[70%] flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 p-6">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Digital Twin Dashboard</h1>
              <p className="text-gray-600">Construction Technology Innovation Platform</p>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-right">
                <p className="text-sm text-gray-600">Last Updated: Just now</p>
                <p className="text-sm text-green-600 font-medium">System Online</p>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white border-b border-gray-200">
          <nav className="flex space-x-8 px-6">
            {tabItems.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center space-x-2 py-4 px-1 border-b-2 font-medium text-sm ${
                    activeTab === tab.id
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-auto">
          <div className="p-6">
            {/* Metrics Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              {metrics.map((metric, index) => (
                <MetricsCard key={index} {...metric} />
              ))}
            </div>

            {/* Dashboard Content based on active tab */}
            <div className="space-y-6">
              {activeTab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <DashboardPanel title="System Performance" />
                  <DashboardPanel title="Real-time Analytics" />
                  <div className="lg:col-span-2">
                    <SystemStatus />
                  </div>
                </div>
              )}
              
              {activeTab === 'sensors' && (
                <div>
                  <DashboardPanel title="Sensor Management" />
                </div>
              )}
              
              {activeTab === 'users' && (
                <div>
                  <DashboardPanel title="User Management" />
                </div>
              )}
              
              {activeTab === 'energy' && (
                <div>
                  <DashboardPanel title="Energy Monitoring" />
                </div>
              )}
              
              {activeTab === 'settings' && (
                <div>
                  <DashboardPanel title="System Settings" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

