'use client'

import { motion } from 'framer-motion'
import { PremiumSidebar } from '@/components/premium-sidebar'
import { PremiumHeader } from '@/components/premium-header'
import { PremiumLiquidBackground } from '@/components/premium-liquid-background'
import { PremiumPanel } from '@/components/premium-panel'
import { MetricDisplay } from '@/components/metric-display'
import {
  Zap,
  TrendingUp,
  Activity,
  BarChart3,
  Cpu,
  Network,
  Database,
  Clock,
} from 'lucide-react'

export default function Page() {
  return (
    <div className="min-h-screen bg-background text-foreground overflow-hidden relative">
      {/* Premium liquid background */}
      <PremiumLiquidBackground />

      {/* Main layout */}
      <div className="relative z-10 flex">
        {/* Premium sidebar */}
        <PremiumSidebar />

        {/* Main content */}
        <div className="ml-72 w-full">
          {/* Premium header */}
          <PremiumHeader />

          {/* Content area */}
          <main className="pt-32 px-4 sm:px-8 lg:px-12 pb-16">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{
                staggerChildren: 0.1,
                delayChildren: 0.2,
              }}
              className="space-y-8"
            >
              {/* Hero Title */}
              <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: [0.23, 1, 0.32, 1] }}
              >
                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-foreground leading-tight">
                  System Performance
                </h1>
                <p className="text-lg text-muted-foreground mt-2">
                  Real-time insights and advanced metrics
                </p>
              </motion.div>

              {/* Top Metrics Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricDisplay
                  label="CPU Usage"
                  value={74}
                  unit="%"
                  trend={{ value: 12, isPositive: false }}
                  delay={0.1}
                />
                <MetricDisplay
                  label="Memory"
                  value={2.4}
                  unit="GB"
                  trend={{ value: 5, isPositive: false }}
                  delay={0.2}
                />
                <MetricDisplay
                  label="Requests/sec"
                  value={8920}
                  trend={{ value: 23, isPositive: true }}
                  delay={0.3}
                />
                <MetricDisplay
                  label="Uptime"
                  value={99.98}
                  unit="%"
                  trend={{ value: 0.02, isPositive: true }}
                  delay={0.4}
                />
              </div>

              {/* Main panels */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Large panel */}
                <PremiumPanel
                  title="Performance Analytics"
                  subtitle="System health & resource allocation"
                  icon={<BarChart3 className="w-6 h-6" />}
                  delay={0.1}
                  className="lg:col-span-2"
                  gradient
                >
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <label className="text-sm font-medium text-muted-foreground">Peak Load</label>
                        <motion.div
                          className="h-32 rounded-2xl bg-gradient-to-br from-primary/20 to-accent/20 border border-primary/30 flex items-center justify-center"
                          whileHover={{ scale: 1.02 }}
                        >
                          <div className="text-center">
                            <motion.p
                              className="text-3xl font-bold text-primary"
                              animate={{ scale: [1, 1.1, 1] }}
                              transition={{ duration: 2, repeat: Infinity, repeatDelay: 1 }}
                            >
                              94%
                            </motion.p>
                            <p className="text-xs text-muted-foreground mt-1">3:45 PM</p>
                          </div>
                        </motion.div>
                      </div>
                      <div className="space-y-3">
                        <label className="text-sm font-medium text-muted-foreground">Avg Latency</label>
                        <motion.div
                          className="h-32 rounded-2xl bg-gradient-to-br from-accent/20 to-primary/20 border border-accent/30 flex items-center justify-center"
                          whileHover={{ scale: 1.02 }}
                        >
                          <div className="text-center">
                            <motion.p
                              className="text-3xl font-bold text-accent"
                              animate={{ scale: [1, 1.1, 1] }}
                              transition={{ duration: 2, repeat: Infinity, repeatDelay: 1.2 }}
                            >
                              42ms
                            </motion.p>
                            <p className="text-xs text-muted-foreground mt-1">↓ 12% lower</p>
                          </div>
                        </motion.div>
                      </div>
                    </div>
                  </div>
                </PremiumPanel>

                {/* Right panel */}
                <PremiumPanel
                  title="System Status"
                  subtitle="Live service health"
                  icon={<Zap className="w-6 h-6" />}
                  delay={0.2}
                  gradient
                >
                  <div className="space-y-4">
                    {[
                      { label: 'API Server', status: 'operational' },
                      { label: 'Database', status: 'operational' },
                      { label: 'Cache', status: 'operational' },
                      { label: 'CDN', status: 'operational' },
                    ].map((service) => (
                      <motion.div
                        key={service.label}
                        className="flex items-center justify-between p-3 rounded-xl bg-muted/50 hover:bg-muted transition-colors"
                        whileHover={{ x: 4 }}
                      >
                        <span className="text-sm font-medium">{service.label}</span>
                        <motion.div
                          animate={{ scale: [1, 1.1, 1] }}
                          transition={{ duration: 2, repeat: Infinity }}
                          className="w-2.5 h-2.5 rounded-full bg-green-500"
                        />
                      </motion.div>
                    ))}
                  </div>
                </PremiumPanel>
              </div>

              {/* Bottom panels */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <PremiumPanel
                  title="Network Health"
                  subtitle="Traffic & connectivity status"
                  icon={<Network className="w-6 h-6" />}
                  delay={0.3}
                  gradient
                >
                  <div className="space-y-4">
                    {[
                      { label: 'Inbound', value: '2.4 Mbps' },
                      { label: 'Outbound', value: '1.8 Mbps' },
                      { label: 'Connections', value: '3,847' },
                    ].map((metric) => (
                      <div key={metric.label} className="space-y-2">
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-muted-foreground">{metric.label}</span>
                          <span className="font-semibold text-foreground">{metric.value}</span>
                        </div>
                        <motion.div
                          className="h-2 rounded-full bg-muted overflow-hidden"
                          initial={{ width: 0 }}
                          animate={{ width: '100%' }}
                          transition={{ duration: 1, delay: 0.5 }}
                        >
                          <motion.div
                            className="h-full bg-gradient-to-r from-primary to-accent"
                            animate={{ x: [0, 100] }}
                            transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                            style={{ width: '40%' }}
                          />
                        </motion.div>
                      </div>
                    ))}
                  </div>
                </PremiumPanel>

                <PremiumPanel
                  title="Storage Utilization"
                  subtitle="Data center resources"
                  icon={<Database className="w-6 h-6" />}
                  delay={0.4}
                  gradient
                >
                  <div className="space-y-4">
                    <motion.div
                      className="relative w-32 h-32 mx-auto"
                      animate={{ rotate: 360 }}
                      transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
                    >
                      <svg className="w-full h-full" viewBox="0 0 100 100">
                        <circle
                          cx="50"
                          cy="50"
                          r="45"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="text-muted"
                        />
                        <motion.circle
                          cx="50"
                          cy="50"
                          r="45"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          className="text-primary"
                          strokeDasharray="141 283"
                          initial={{ strokeDashoffset: 141 }}
                          animate={{ strokeDashoffset: 0 }}
                          transition={{ duration: 2, delay: 0.5 }}
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="text-xl font-bold text-primary">68%</span>
                      </div>
                    </motion.div>
                    <p className="text-sm text-center text-muted-foreground">
                      3.2 TB of 4.7 TB used
                    </p>
                  </div>
                </PremiumPanel>
              </div>

              {/* Footer */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.8 }}
                className="flex items-center justify-between text-sm text-muted-foreground mt-12 pt-6 border-t border-white/10"
              >
                <span>Last updated 2 minutes ago</span>
                <div className="flex items-center gap-2">
                  <motion.div
                    animate={{ scale: [1, 1.2, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                  >
                    <Clock className="w-4 h-4" />
                  </motion.div>
                  Real-time updates enabled
                </div>
              </motion.div>
            </motion.div>
          </main>
        </div>
      </div>
    </div>
  )
}
