import { useState } from 'react'
import ModaleAccident from './ModaleAccident'

export default function InformationAccidentCnss({ entreprise, darkMode }) {
  const [ouvert, setOuvert] = useState(true)
  if (!ouvert) return null
  return <ModaleAccident titre="Accident du travail" idTitre="acc-information-titre" entreprise={entreprise} codePays="BJ" darkMode={darkMode} compacte onClose={() => setOuvert(false)}>
    <div className="acc-rappel-corps">
      <p>Assurez les premiers soins et préparez les démarches auprès de la CNSS et de l’inspection du travail.</p>
      <p>Pour connaître vos obligations et les conséquences applicables, consultez le <a href="https://cnss.bj/wp-content/uploads/2019/11/Benin-Code-securite-sociale-2003-MAJ-2007.pdf" target="_blank" rel="noopener noreferrer">Code de sécurité sociale publié par la CNSS ↗</a> ou rapprochez-vous des services compétents.</p>
      <button type="button" className="acc-btn acc-btn-primaire" onClick={() => setOuvert(false)}>J’ai compris</button>
    </div>
  </ModaleAccident>
}
