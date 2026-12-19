import { useEffect, useRef } from 'react'
import { Chart as ChartJS, LineController, LineElement, PointElement, LinearScale, LogarithmicScale, Filler, Title, Tooltip, Legend, CategoryScale } from 'chart.js'

ChartJS.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  LogarithmicScale,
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

const EquityChart = ({ mom, ihsg }: { mom: EquityData; ihsg: EquityData }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const chartRef = useRef<ChartJS<'line'> | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    chartRef.current?.destroy()
    chartRef.current = new ChartJS(canvasRef.current, {
      type: 'line',
      data: {
        labels: mom.equity.map((p) => p[0]),
        datasets: [
          {
            label: 'Momentum',
            data: mom.equity.map((p) => p[1]),
            borderColor: '#1E88E5',
            backgroundColor: 'rgba(30,136,229,0.12)',
            borderWidth: 2.6,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.12,
          },
          {
            label: 'IHSG',
            data: ihsg.equity.map((p) => p[1]),
            borderColor: '#9AA3B2',
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.12,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 900 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend,
          tooltip: {
            ...tip,
            callbacks: { label: (c: any) => ` ${c.dataset.label}: ${c.parsed.y.toFixed(2)}×` },
          },
        },
        scales: {
          x: {
            grid: { color: grid },
            ticks: { color: axis, maxTicksLimit: 9, font: { size: 11 } },
            border: { color: 'rgba(16,24,40,0.1)' },
          },
          y: {
            type: 'logarithmic',
            grid: { color: grid },
            ticks: { color: axis, font: { size: 11 }, callback: (v: any) => v + '×' },
            border: { color: 'rgba(16,24,40,0.1)' },
          },
        },
      },
    })
    return () => {
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [mom.equity, ihsg.equity])

  return <canvas ref={canvasRef} id="eqChart" />
}

export default EquityChart
