import { CheckboxOutline, SquareOutline } from 'react-ionicons'


function LabelledToggle({label, buttonText, state, setState, disabled = false}) {

    return <>
    <div className="stove-component">
        { label ? <span className="stove-component--label">{label}</span> : <span></span> }
        <button 
            className={`stove--labelled-toggle stove--labelled-toggle__${state} stove--query-item`}
            onClick={() => setState(!state)}
            disabled= {disabled}
        >
            {state ? 
                <CheckboxOutline color="white" height="25px" width="25px" />
            :
                <SquareOutline color={"var(--ubyssey-blue)"} height="25px" width="25px"/>
            }
        <span className="stove--labelled-toggle__label">{buttonText}</span>
    </button>
    </div>
    </>
}

export default LabelledToggle;