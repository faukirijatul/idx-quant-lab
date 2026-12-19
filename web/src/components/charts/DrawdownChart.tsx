import { useEffect, useRef } from 'react'
import {
  Chart as ChartJS,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  Filler,
  Title,
  Tooltip,
  Legend,
  CategoryScale,
} from 'chart.js'

ChartJS.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  Filler,
  Title,
  Tooltip,
  Legend,
  CategoryScale,
)

interface EquityData {
  cagr: number
  sharpe: number
  max_dd: number
  final: number
  equity: [string, number][]
  drawdown: [string, number][]
  yearly: Record<string, number>
}

const grid = 'rgba(16,24,40,0.06)'
const axis = '#98A2B3'
const tip = {
  backgroundColor: '#FFFFFF',
  borderColor: 'rgba(16,24,40,0.12)',
  borderWidth: 1,
  padding: 12,
  titleColor: '#0F1522',
  bodyColor: '#161B24',
}
const legend = {
  position: 'top' as const,
  align: 'end' as const,
  labels: {
    color: '#67717F',
    boxWidth: 10,
    boxHeight: 10,
    font: { size: 12 },
    usePointStyle: true,
    pointStyle: 'rectRounded',
  },
}

const DrawdownChart = ({ mom, ihsg }: { mom: EquityData; ihsg: EquityData }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const chartRef = useRef<ChartJS<'line'> | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    chartRef.current?.destroy()
    chartRef.current = new ChartJS(canvasRef.current, {
      type: 'line',
      data: {
        labels: mom.drawdown.map((p) => p[0]),
        datasets: [
          {
            label: 'Momentum',
            data: mom.drawdown.map((p) => p[1] * 100),
            borderColor: '#1E88E5',
            borderWidth: 1.8,
            backgroundColor: 'rgba(30,136,229,0.12)',
            fill: true,
            pointRadius: 0,
            tension: 0.1,
          },
          {
            label: 'IHSG',
            data: ihsg.drawdown.map((p) => p[1] * 100),
            borderColor: '#9AA3B2',
            borderWidth: 1.3,
            borderDash: [4, 4],
            pointRadius: 0,
            tension: 0.1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 800 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend,
          tooltip: {
            ...tip,
            callbacks: { label: (c: any) => ` ${c.dataset.label}: ${c.parsed.y.toFixed(1)}%` },
          },
        },
        scales: {
          x: {
            grid: { color: grid },
            ticks: { color: axis, maxTicksLimit: 6, font: { size: 11 } },
            border: { color: 'rgba(16,24,40,0.1)' },
          },
          y: {
            max: 0,
            grid: { color: grid },
            ticks: { color: axis, font: { size: 11 }, callback: (v: any) => v + '%' },
            border: { color: 'rgba(16,24,40,0.1)' },
          },
        },
      },
    })
    return () => {
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [mom.drawdown, ihsg.drawdown])

  return <canvas ref={canvasRef} id="ddChart" />
}

export default DrawdownChart
