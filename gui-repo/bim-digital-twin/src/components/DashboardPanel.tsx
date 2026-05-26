'use client';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';

interface DashboardPanelProps {
  title: string;
}

export default function DashboardPanel({ title }: DashboardPanelProps) {
  // Sample data for charts
  const performanceData = [
    { name: '00:00', value: 85 },
    { name: '04:00', value: 75 },
    { name: '08:00', value: 95 },
    { name: '12:00', value: 88 },
    { name: '16:00', value: 92 },
    { name: '20:00', value: 87 },
  ];

  const analyticsData = [
    { name: 'Temperature', value: 23.5 },
    { name: 'Humidity', value: 45.2 },
    { name: 'Pressure', value: 1013.25 },
    { name: 'CO2', value: 400 },
  ];

  const getChartContent = () => {
    switch (title) {
      case 'System Performance':
        return (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={performanceData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="value" stroke="#3B82F6" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        );
      case 'Real-time Analytics':
        return (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={analyticsData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="value" fill="#10B981" />
            </BarChart>
          </ResponsiveContainer>
        );
      case 'Sensor Management':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {['Temperature Sensor', 'Humidity Sensor', 'Motion Detector', 'Air Quality Monitor'].map((sensor, index) => (
                <div key={index} className="p-4 border border-gray-200 rounded-lg">
                  <div className="flex justify-between items-center">
                    <span className="font-medium">{sensor}</span>
                    <span className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded-full">Active</span>
                  </div>
                  <div className="mt-2 text-sm text-gray-600">
                    Status: Online | Last Update: 2 min ago
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      case 'User Management':
        return (
          <div className="space-y-4">
            {['John Doe - Admin', 'Jane Smith - Engineer', 'Mike Johnson - Viewer', 'Sarah Wilson - Manager'].map((user, index) => (
              <div key={index} className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                    {user.split(' ')[0][0]}
                  </div>
                  <span>{user}</span>
                </div>
                <button className="px-3 py-1 text-sm bg-blue-100 text-blue-800 rounded-md hover:bg-blue-200">
                  Manage
                </button>
              </div>
            ))}
          </div>
        );
      case 'Energy Monitoring':
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="text-center p-4 bg-blue-50 rounded-lg">
                <div className="text-2xl font-bold text-blue-600">2.4 kW</div>
                <div className="text-sm text-gray-600">Current Usage</div>
              </div>
              <div className="text-center p-4 bg-green-50 rounded-lg">
                <div className="text-2xl font-bold text-green-600">89%</div>
                <div className="text-sm text-gray-600">Efficiency</div>
              </div>
              <div className="text-center p-4 bg-yellow-50 rounded-lg">
                <div className="text-2xl font-bold text-yellow-600">$42.50</div>
                <div className="text-sm text-gray-600">Daily Cost</div>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={performanceData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="value" stroke="#F59E0B" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        );
      case 'System Settings':
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <h3 className="text-lg font-medium">General Settings</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span>Auto-refresh interval</span>
                    <select className="border border-gray-300 rounded-md px-3 py-1">
                      <option>30 seconds</option>
                      <option>1 minute</option>
                      <option>5 minutes</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Data retention</span>
                    <select className="border border-gray-300 rounded-md px-3 py-1">
                      <option>30 days</option>
                      <option>90 days</option>
                      <option>1 year</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="space-y-4">
                <h3 className="text-lg font-medium">Notifications</h3>
                <div className="space-y-3">
                  {['Email alerts', 'Push notifications', 'SMS alerts'].map((setting, index) => (
                    <div key={index} className="flex items-center justify-between">
                      <span>{setting}</span>
                      <input type="checkbox" className="h-4 w-4 text-blue-600" defaultChecked={index < 2} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      default:
        return (
          <div className="text-center text-gray-500 py-8">
            <p>Content for {title} will be displayed here</p>
          </div>
        );
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">{title}</h3>
      {getChartContent()}
    </div>
  );
}
