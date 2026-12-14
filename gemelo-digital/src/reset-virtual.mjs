// Reinicio exclusivamente visual, nunca durante una operación ni en modo real.
export function resetVirtual({real,storedStep,sim,demo,stop,clearAudio,clearLights,redraw}) {
 if(real||storedStep||sim.active||demo.running)return false;
 clearAudio();stop('Reinicio de escenario virtual',false);sim.reset();clearLights();redraw();return true;
}
