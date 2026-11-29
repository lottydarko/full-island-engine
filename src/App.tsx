/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { BehaviorLab } from './ui/BehaviorLab';
import { Demo2Arena } from './ui/Demo2Arena';

function isInitialLabMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('lab') === '1';
}

export default function App() {
  const [labMode, setLabMode] = useState<boolean>(isInitialLabMode);

  if (labMode) {
    return <BehaviorLab onOpenDrivingWorld={() => setLabMode(false)} />;
  }

  return <Demo2Arena onOpenBehaviorLab={() => setLabMode(true)} />;
}
