# BIM Digital Twin Dashboard

A modern BIM (Building Information Modeling) Digital Twin visualization platform built with Next.js, React Three Fiber, and Three.js. This application provides an interactive 3D building model viewer alongside a comprehensive dashboard for monitoring building systems, analytics, and controls.

## Features

### 🏗️ 3D Model Visualization
- **Interactive 3D BIM Model**: Load and display GLTF/GLB building models
- **Orbit Controls**: Pan, zoom, and rotate around the 3D model
- **Optimized Rendering**: WebGL optimizations for smooth performance
- **Error Handling**: Robust fallbacks for WebGL context issues
- **Model Scaling**: Automatic centering and scaling of imported models

### 📊 Dashboard Features
- **Real-time Metrics**: Building performance indicators and KPIs
- **System Status**: HVAC, electrical, and security system monitoring
- **Analytics Tab**: Energy consumption and efficiency analytics
- **Controls Panel**: Building automation and control interfaces
- **Responsive Design**: Optimized for desktop and tablet viewing

### 🛡️ Reliability Features
- **Error Boundaries**: Graceful handling of component failures
- **WebGL Context Recovery**: Automatic recovery from GPU context loss
- **Suspense Loading**: Smooth loading states for 3D models
- **Fallback Components**: Alternative displays when 3D fails

## Technology Stack

- **Frontend Framework**: Next.js 14+ with App Router
- **3D Graphics**: React Three Fiber + Three.js
- **3D Utilities**: @react-three/drei for enhanced 3D components
- **Styling**: Tailwind CSS for responsive design
- **TypeScript**: Full type safety throughout the application
- **Model Format**: GLTF 2.0 for 3D building models

## Project Structure

```
bim-digital-twin/
├── src/
│   ├── app/
│   │   ├── page.tsx              # Main application page
│   │   ├── layout.tsx            # Root layout component
│   │   └── globals.css           # Global styles
│   └── components/
│       ├── BIMDashboard.tsx      # Main dashboard container
│       ├── BIMModelViewer.tsx    # 3D model viewer component
│       ├── DashboardTabs.tsx     # Dashboard tab navigation
│       └── ErrorBoundary.tsx     # Error handling component
├── public/
│   └── models/
│       ├── House Project.gltf    # Main building model
│       └── House Project.bin     # Model binary data
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 18+ installed
- npm, yarn, pnpm, or bun package manager
- Modern web browser with WebGL support
- GPU with adequate memory for 3D rendering

### Installation

1. **Clone the repository**:
   ```bash
   git clone <your-repo-url>
   cd bim-digital-twin
   ```

2. **Install dependencies**:
   ```bash
   npm install
   # or
   yarn install
   # or
   pnpm install
   # or
   bun install
   ```

3. **Add your BIM model**:
   - Place your GLTF model files in `public/models/`
   - Ensure the main model is named `House Project.gltf`
   - Include any associated `.bin` files in the same directory

4. **Start the development server**:
   ```bash
   npm run dev
   # or
   yarn dev
   # or
   pnpm dev
   # or
   bun dev
   ```

5. **Open in browser**:
   Navigate to [http://localhost:3000](http://localhost:3000)

## Usage

### 3D Model Interaction
- **Orbit**: Left-click and drag to rotate around the model
- **Pan**: Right-click and drag to pan the view
- **Zoom**: Scroll wheel or pinch to zoom in/out
- **Reset**: The model auto-centers and scales on load

### Dashboard Navigation
- **Overview**: General building metrics and status
- **Systems**: HVAC, electrical, and security system details
- **Analytics**: Energy consumption and performance trends
- **Controls**: Building automation and manual controls

## Configuration

### Model Settings
To optimize your BIM model for web display:

```typescript
// In BIMModelViewer.tsx, adjust these settings:
const SCALE_FACTOR = 0.01;  // Reduce for smaller models
const MAX_MATERIALS = 10;   // Limit material complexity
const ENABLE_SHADOWS = false; // Disable for better performance
```

### WebGL Optimization
For better performance on lower-end devices:

```typescript
// Canvas settings in BIMDashboard.tsx:
<Canvas
  gl={{ 
    antialias: false,        // Disable for performance
    powerPreference: "default", // Use integrated GPU
    pixelRatio: Math.min(window.devicePixelRatio, 1.5)
  }}
/>
```

## Troubleshooting

### Common Issues

**WebGL Context Lost Error**:
- Reduce model complexity or scale
- Close other GPU-intensive applications
- Try a different browser or update GPU drivers

**Model Not Loading**:
- Check file paths in `public/models/`
- Ensure GLTF file is valid (test in a GLTF viewer)
- Check browser console for specific errors

**Performance Issues**:
- Reduce `SCALE_FACTOR` in BIMModelViewer
- Disable shadows and antialiasing
- Optimize the original GLTF model (reduce polygons, textures)

**Hydration Errors**:
- Ensure all dynamic content is properly handled
- Check for client-only rendering where needed

### Browser Compatibility

| Browser | Version | WebGL Support | Status |
|---------|---------|---------------|--------|
| Chrome  | 90+     | 2.0           | ✅ Full |
| Firefox | 88+     | 2.0           | ✅ Full |
| Safari  | 14+     | 2.0           | ✅ Full |
| Edge    | 90+     | 2.0           | ✅ Full |

## Development

### Adding New Features

1. **New Dashboard Tab**:
   ```typescript
   // Add to DashboardTabs.tsx
   const tabs = [
     // ... existing tabs
     { id: 'newtab', label: 'New Feature' }
   ];
   ```

2. **Model Enhancements**:
   ```typescript
   // Extend BIMModelViewer.tsx
   const enhanceScene = (scene: Object3D) => {
     // Add lighting, materials, animations
   };
   ```

3. **Dashboard Widgets**:
   Create new components in `src/components/` following the existing patterns.

### Testing

```bash
# Run type checking
npm run type-check

# Build for production
npm run build

# Test production build locally
npm run start
```

## Deployment

### Vercel (Recommended)

1. Connect your GitHub repository to Vercel
2. Deploy automatically on push to main branch
3. Environment variables are handled automatically

### Other Platforms

```bash
# Build for production
npm run build

# Export static files (if using static export)
npm run export
```

## Performance Optimization

### Model Optimization Tips
- Use Draco compression for GLTF files
- Reduce texture sizes (max 1024x1024 for web)
- Minimize polygon count while maintaining detail
- Use instancing for repeated elements
- Consider level-of-detail (LOD) models

### Code Optimization
- Implement React.memo for dashboard components
- Use useMemo for expensive calculations
- Lazy load dashboard tabs
- Implement virtual scrolling for large lists

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request



## Acknowledgments

- Three.js community for excellent 3D web graphics
- React Three Fiber for React integration
- Next.js team for the amazing framework
- GLTF specification contributors

## Support

If you encounter issues or need help:
1. Check the troubleshooting section above
2. Search existing GitHub issues
3. Create a new issue with detailed information
4. Include browser version, GPU info, and console logs

"
