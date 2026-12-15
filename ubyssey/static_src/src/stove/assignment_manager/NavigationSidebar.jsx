import SvgStoveNameplateBlue from './stove-nameplate-blue.svg';
import SvgStoveIcon from './stove-icon-blue.svg';
import sidebarSections from './SidebarSections.json';
import { useState } from "react";
import WebPushButton from './WebpushButton.jsx';

export default function NavigationSidebar() {

  const [isHovered, setIsHovered] = useState(false);

  function SectionGroup({groupName, sections}) {
    const sectionItems = sections.map(section => 
        <li className={`section-navigation-item ${section.disabled ? 'section-navigation-item-disabled' : ''}`}><a href={section.path}>{section.name}</a></li>
    )
    return <ul className="section-navigation-grouping">
      <span className="section-navigation-title">{groupName}</span>
      {sectionItems}
    </ul>
  }

  let sectionGroups = [];

  for (const group of sidebarSections) {
    sectionGroups.push(
        <SectionGroup groupName={group.name} sections={group.sections} />
    )
  }

  return <div class="navigation-panel" 
      onMouseLeave={() => setIsHovered(false)}>
        {isHovered ?
      <div class="expanded-navigation-panel">
                <div className="stove-logo-container"><a href="/stove"><SvgStoveNameplateBlue className="stove-logo"/></a></div>
                  {sectionGroups}
                  {/* hardcoded the notification tab to allow extra functionality */}
             <WebPushButton />
      </div>
      : 
      <div class="collapsed-navigation-panel">
        <SvgStoveIcon onMouseEnter={() => setIsHovered(true)} /> 
      </div>
      }
            
        </div>
}