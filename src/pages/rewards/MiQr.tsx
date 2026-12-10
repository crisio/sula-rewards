// Mi QR: el código para pagar en caja, grande y con la cuenta regresiva (se renueva solo; ver usePayCode).
import { useAccount } from '../../components/AccountShell'
import Qr from '../../components/Qr'
import { SubBar } from '../../components/RewardsApp'
import { lempiras } from '../../lib/format'
import { usePayCode } from '../account/PayQr'

export default function MiQr() {
  const { wallet } = useAccount()
  const { code, fresh, error, visible, renewIn, fetchCode } = usePayCode()
  return (
    <>
      <SubBar close={false} />
      <div className="rx-body rx-page rx-qr-page">
        <h1 className="rx-title rx-title-bold">Mi QR</h1>
        <p className="rx-lead">Paga usando el siguiente código QR</p>
        <div className={`rx-qr${fresh ? '' : ' rx-qr-wait'}`}>
          {fresh && code ? <Qr value={code} alt="Tu código para pagar en caja" size={640} /> : <span>{error ? 'Sin código' : 'Generando tu código…'}</span>}
        </div>
        {error ? (
          <button type="button" className="rx-pill rx-pill-outline" onClick={() => void fetchCode()}>
            Intentar de nuevo
          </button>
        ) : (
          <strong className="rx-countdown rx-num" aria-live="off">
            {visible ? `0:${String(fresh ? renewIn : 0).padStart(2, '0')}` : 'En pausa'}
          </strong>
        )}
        <p className="rx-muted rx-qr-note">
          Saldo disponible <b className="rx-num">{wallet ? lempiras(wallet.balance_cents) : '…'}</b>. El código cambia cada 30 segundos: muéstralo
          en caja, no lo mandes por mensaje.
        </p>
      </div>
    </>
  )
}
