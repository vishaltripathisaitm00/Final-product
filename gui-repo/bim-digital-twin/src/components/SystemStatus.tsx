import { CheckCircle, AlertTriangle, XCircle, Clock } from 'lucide-react';

export default function SystemStatus() {
  const systemComponents = [
    { name: 'Database Connection', status: 'online', message: 'Connected successfully' },
    { name: 'API Gateway', status: 'online', message: 'All endpoints responding' },
    { name: 'Sensor Network', status: 'warning', message: '2 sensors offline' },
    { name: 'Data Processing', status: 'online', message: 'Processing normally' },
    { name: 'Backup System', status: 'maintenance', message: 'Scheduled maintenance' },
    { name: 'Security Monitor', status: 'online', message: 'No threats detected' },
  ];

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'online':
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case 'warning':
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      case 'offline':
        return <XCircle className="h-5 w-5 text-red-500" />;
      case 'maintenance':
        return <Clock className="h-5 w-5 text-blue-500" />;
      default:
        return <CheckCircle className="h-5 w-5 text-gray-500" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'online':
        return 'bg-green-100 text-green-800';
      case 'warning':
        return 'bg-yellow-100 text-yellow-800';
      case 'offline':
        return 'bg-red-100 text-red-800';
      case 'maintenance':
        return 'bg-blue-100 text-blue-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-lg font-semibold text-gray-900">System Status</h3>
        <div className="flex items-center space-x-2">
          <div className="w-3 h-3 bg-green-400 rounded-full animate-pulse"></div>
          <span className="text-sm text-gray-600">Live Status</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {systemComponents.map((component, index) => (
          <div key={index} className="p-4 border border-gray-200 rounded-lg hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center space-x-2">
                {getStatusIcon(component.status)}
                <span className="font-medium text-gray-900">{component.name}</span>
              </div>
              <span className={`px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(component.status)}`}>
                {component.status.charAt(0).toUpperCase() + component.status.slice(1)}
              </span>
            </div>
            <p className="text-sm text-gray-600">{component.message}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 pt-6 border-t border-gray-200">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-center">
          <div>
            <div className="text-2xl font-bold text-green-600">98.7%</div>
            <div className="text-sm text-gray-600">Uptime</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-blue-600">1.2ms</div>
            <div className="text-sm text-gray-600">Avg Response</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-purple-600">15.4GB</div>
            <div className="text-sm text-gray-600">Data Processed</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-orange-600">99.2%</div>
            <div className="text-sm text-gray-600">Data Accuracy</div>
          </div>
        </div>
      </div>
    </div>
  );
}
