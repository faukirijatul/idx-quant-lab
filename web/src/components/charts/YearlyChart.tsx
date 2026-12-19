import { useEffect, useRef } from 'react'
import {
  Chart as ChartJS,
  BarController,
  BarElement,
  LinearScale,
  Title,
  Tooltip,
  Legend,
  CategoryScale,
} from 'chart.js'

ChartJS.register(BarController, BarElement, LinearScale, Title, Tooltip, Legend, CategoryScale)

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

const YearlyChart = ({ mom, ihsg }: { mom: EquityData; ihsg: EquityData }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const chartRef = useRef<ChartJS<'bar'> | null>(null)
  const yrs = Object.keys(mom.yearly || {}).sort()

  useEffect(() => {
    if (!canvasRef.current) return
    chartRef.current?.destroy()
    chartRef.current = new ChartJS(canvasRef.current, {
      type: 'bar',
      data: {
        labels: yrs,
        datasets: [
          {
            label: 'Momentum',
            data: yrs.map((y) => mom.yearly[y] ?? null),
            backgroundColor: '#1E88E5',
            borderRadius: 4,
            borderSkipped: false,
          },
          {
            label: 'IHSG',
            data: yrs.map((y) => ihsg.yearly[y] ?? null),
            backgroundColor: '#C7CEDA',
            borderRadius: 4,
            borderSkipped: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 800 },
        plugins: {
          legend,
          tooltip: {
            ...tip,
            callbacks: { label: (c: any) => ` ${c.dataset.label}: ${fmtPct(c.parsed.y, 1)}` },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: axis, font: { size: 10.5 } },
            border: { color: 'rgba(16,24,40,0.1)' },
          },
          y: {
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
  }, [mom.yearly, ihsg.yearly])

  return <canvas ref={canvasRef} id="yrChart" />
}

const fmtPct = (v: number, d = 2) => (v == null ? '-' : (v > 0 ? '+' : '') + v.toFixed(d) + '%')

export default YearlyChart
