import { useState } from "react";

function TextInput({label, onChange, onFocus, onBlur, disabled = false}) {
    const [isFocused, setFocused] = useState(false)

    return <>
    <div className="stove-component">
        { label ? <span className="stove-component--label">{label}</span> : <span></span> }
        <input type="text" 
            className="stove--query-item stove--text-input"
            onFocus={(e) => {setFocused(true); onFocus(e.target.value)}} 
            onChange={(e) => onChange(e.target.value)} 
            onBlur={(e)=>{setFocused(false); onBlur(e.target.value)}}
            disabled={disabled && !isFocused} 
            placeholder="Search..."/>
       
    </div>
    </>
}

export default TextInput;